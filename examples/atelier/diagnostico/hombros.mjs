/** Lámina ortográfica del GLB animado. Node, Three.js y sharp, sin GPU ni servidor. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import sharp from 'sharp';
import { AnimationMixer, MeshBasicMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const [, , source, output] = process.argv;
assert(source, 'Indica el GLB de ensayo, por ejemplo out/mangas-Atelier.glb');
const name = basename(source, '.glb').replace(/^mangas-/, '');
assert(/^[\w-]+$/.test(name), 'El nombre de la receta debe ser alfanumérico');
const dest = output ?? resolve('out', 'hombros-' + name.toLowerCase() + '.png');
sharp.concurrency(1);

// Leer los colores base de las texturas incrustadas. Las prendas y el rostro son unlit.
// Se omiten las luces y los mapas de normales de los guantes para medir la cobertura.
const loader = new GLTFLoader();
const textures = new Map();
loader.register(parser => ({
  name: 'albedo',
  async loadMaterial(i) {
    const doc = parser.json, base = doc.materials[i].pbrMetallicRoughness;
    const id = doc.textures[base.baseColorTexture.index].source;
    if (!textures.has(id)) {
      const view = parser.getDependency('bufferView', doc.images[id].bufferView);
      textures.set(id, view.then(data => sharp(Buffer.from(data)).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
    }
    const mat = new MeshBasicMaterial({ name: doc.materials[i].name });
    mat.userData.image = id;
    return mat;
  },
}));
const bytes = await readFile(source);
const { scene, animations } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
for (const [id, pending] of textures) textures.set(id, await pending);
const parts = [];
scene.traverse(o => {
  if (!o.isSkinnedMesh) return;
  const { data, info } = textures.get(o.material.userData.image);
  assert.equal(info.channels, 3);
  assert.equal(data.length, 3 * info.width * info.height);
  parts.push({ mesh: o, indices: o.geometry.index.array, uv: o.geometry.attributes.uv.array,
    pixels: data, w: info.width, h: info.height });
});
const mixer = new AnimationMixer(scene);
const skeleton = parts[0].mesh.skeleton;
const joint = name => skeleton.getBoneByName(name).getWorldPosition(new Vector3());

function pose(clip, time) {
  mixer.stopAllAction();
  const track = animations.find(a => a.name === clip);
  assert(track && time < track.duration, 'Falta el clip ' + clip);
  mixer.clipAction(track).reset().play().time = time;
  mixer.update(0);
  scene.updateMatrixWorld(true);
  const v = new Vector3();
  let top = -Infinity;
  for (const part of parts) {
    const mesh = part.mesh;
    // Los atributos son compartidos en el GLB de Ara. Evaluar sólo los puntos de cada primitiva.
    part.ids ??= new Set(part.indices);
    part.xyz ??= new Float32Array(mesh.geometry.attributes.position.count * 3);
    for (const i of part.ids) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(part.xyz, i * 3);
      top = Math.max(top, v.y);
    }
  }
  return top;
}

// Interpolación baricéntrica en proyección ortográfica, con profundidad y muestreo bilineal.
// Conserva ambas caras del tejido, como en la primitiva Dress del GLB.
function raster(part, p, width, height, depth, rgb) {
  const { indices, uv, pixels, w, h } = part;
  for (let f = 0; f < indices.length; f += 3) {
    const i = indices[f], j = indices[f + 1], k = indices[f + 2];
    const x = p[3*i], y = p[3*i+1], z = p[3*i+2];
    const ax = p[3*j], ay = p[3*j+1], bx = p[3*k], by = p[3*k+1];
    const x0 = Math.max(0, Math.ceil(Math.min(x, ax, bx)));
    const x1 = Math.min(width - 1, Math.floor(Math.max(x, ax, bx)));
    const y0 = Math.max(0, Math.ceil(Math.min(y, ay, by)));
    const y1 = Math.min(height - 1, Math.floor(Math.max(y, ay, by)));
    if (x0 > x1 || y0 > y1) continue;
    const a = ax-x, b = ay-y, c = bx-x, d = by-y, det = a*d-b*c;
    if (Math.abs(det) < 1e-9) continue;
    for (let row = y0; row <= y1; row++) for (let col = x0; col <= x1; col++) {
      const u = (d*(col-x)-c*(row-y))/det, v = (a*(row-y)-b*(col-x))/det, t = 1-u-v;
      if (u < -1e-8 || v < -1e-8 || t < -1e-8) continue;
      const at = row * width + col, distance = t*z + u*p[3*j+2] + v*p[3*k+2];
      if (distance <= depth[at]) continue;
      depth[at] = distance;
      const tx = (t*uv[i*2]+u*uv[j*2]+v*uv[k*2])*w - 0.5;
      const ty = (t*uv[i*2+1]+u*uv[j*2+1]+v*uv[k*2+1])*h - 0.5;
      const ix = Math.floor(tx), iy = Math.floor(ty), s = tx-ix, r = ty-iy;
      const a0 = 3*((ix+w)%w), a1 = 3*((ix+w+1)%w);
      const b0 = 3*w*((iy+h)%h), b1 = 3*w*((iy+h+1)%h);
      for (let channel = 0; channel < 3; channel++) {
        const top = (1-s)*pixels[a0+b0+channel] + s*pixels[a1+b0+channel];
        const bottom = (1-s)*pixels[a0+b1+channel] + s*pixels[a1+b1+channel];
        rgb[3*at+channel] = Math.round((1-r)*top + r*bottom);
      }
    }
  }
}

async function render(center, span, azimuth, elevation, w, h) {
  const width = 3*w, height = 3*h;
  const rgb = Buffer.alloc(width * height * 3, Buffer.from([237, 240, 245]));
  const depth = new Float32Array(width * height).fill(-Infinity);
  const a = azimuth * Math.PI / 180, b = elevation * Math.PI / 180;
  const right = new Vector3(Math.cos(a), 0, -Math.sin(a));
  const normal = new Vector3(Math.sin(a)*Math.cos(b), Math.sin(b), Math.cos(a)*Math.cos(b));
  const down = new Vector3().crossVectors(right, normal);
  const scale = width / span, v = new Vector3();
  const screen = new Float32Array(Math.max(...parts.map(part => part.xyz.length)));
  for (const part of parts) {
    for (const id of part.ids) {
      v.fromArray(part.xyz, 3 * id).sub(center);
      screen[3*id] = v.dot(right)*scale + width/2;
      screen[3*id+1] = v.dot(down)*scale + height/2;
      screen[3*id+2] = v.dot(normal);
    }
    raster(part, screen, width, height, depth, rgb);
  }
  return sharp(rgb, { raw: { width, height, channels: 3 } }).resize(w, h).png().toBuffer();
}

const shots = [['Reference', 0], ['Idle', .6], ['Walk', .6], ['Run', .6], ['Wave', .6], ['Cheer', 1/6]];
const width = 2044, height = 2237, columns = [181, 749, 1065, 1381, 1697];
const labels = [], views = [];
function label(x, y, size, text, strong = false) {
  labels.push(`<text x="${x}" y="${y}" font-family="sans-serif" font-size="${size}"
    font-weight="${strong ? 700 : 400}" fill="${strong ? '#212744' : '#596380'}">${text}</text>`);
}
label(36, 64, 40, 'Camelia   /   ' + name, true);
label(36, 106, 21, 'Mangas y hombros · Vista frontal y dos ángulos de cada sisa');
['Derecho · anterior', 'Derecho · posterior', 'Izquierdo · anterior', 'Izquierdo · posterior'].forEach(
  (text, i) => label(columns[i+1], 106, 21, text));
for (const [index, [clip, time]] of shots.entries()) {
  const top = 145 + index * 344;
  const crown = pose(clip, time);
  const shoulders = [joint('RightArm'), joint('LeftArm')];
  const target = shoulders[0].clone().lerp(shoulders[1], .5);
  target.y = crown - .275;
  views.push({ top, left: columns[0], input: await render(target, 1, 0, 0, 560, 336) });
  for (const [side, sign] of [-1, 1].entries()) {
    const pivot = shoulders[side].clone().add(new Vector3(.012*sign, -.025, 0));
    for (const [k, angle] of [62, 122].entries()) {
      const input = await render(pivot, .243, sign*angle, -20, 308, 336);
      views.push({ top, left: columns[1 + side*2 + k], input });
    }
  }
  label(36, top + 155, 23, clip, true);
  label(36, top + 191, 20, time.toFixed(clip === 'Cheer' ? 3 : 2).replace('.', ',') + ' s');
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${labels.join('')}</svg>`;
await sharp({ create: { width, height, channels: 3, background: '#fff' } })
  .composite([...views, { input: Buffer.from(svg) }]).removeAlpha()
  .png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(dest);
console.log(dest);
