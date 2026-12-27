// Standalone three-vrm host. The only garment integration is attachCloth().
import { Scene, WebGLRenderer, OrthographicCamera, HemisphereLight, DirectionalLight, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { readGLB } from '../../packages/secondary-motion/binary.mjs';
import { poseAvatar, attachCloth } from '../../packages/secondary-motion/vrm-player.mjs';

const el = id => document.getElementById(id);
const select = (name, i) => [...el(name).children].forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
const canvas = document.querySelector('canvas'), scene = new Scene();
const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
const camera = new OrthographicCamera(-1, 1, 1, -1, .01, 30);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.minZoom = .45;
controls.maxZoom = 4;
const light = new DirectionalLight(0xfff9f5, 2.15);
light.position.set(4, 6, 4);
scene.add(new HemisphereLight(0xfffaff, 0xe0dcf0, 1.68), light);
const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
const views = ['walk', 'run', 'extreme'];
const labels = { skirt: 'Falda', hood: 'Capucha', cords: 'Cordones' };
const rows = document.querySelector('tbody');
const ui = ['gaits', 'lens'].flatMap(id => [...el(id).children]).concat(el('play'), el('step'));
let avatar, cloth, frame = 0, playing = false, motion = 0, lens = 0, version = 0;
let show = true, forced = false, scale = 1, waist = 1, neck = 1.6, ticket, last, elapsed;
const draw = () => { if (avatar) renderer.render(scene, camera); };
// A burst of manual steps advances all physics ticks but only needs one draw.
let dirty = false;
function requestDraw() {
  if (dirty) return;
  dirty = true;
  requestAnimationFrame(() => { dirty = false; draw(); });
}
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  const half = scale / Math.min(1, w / h * (lens ? 1.1 : 1.85));
  camera.top = half;
  camera.right = half * w / h;
  camera.bottom = -half;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
  draw();
}
new ResizeObserver(resize).observe(canvas);
controls.addEventListener('change', draw);
function focus(i) {
  lens = i;
  select('lens', i);
  const skirt = cloth?.zones.includes('skirt');
  const y = i ? skirt ? waist * .90 : waist + (neck - waist) * .64 : neck * .52;
  scale = i ? (neck - waist) * .75 : neck * .69;
  controls.target.set(0, y, 0);
  camera.position.set(i ? 0 : 2, y + .12, i === 2 ? -4 : 4);
  camera.zoom = 1;
  controls.update();
  resize();
}
function report() {
  el('clock').textContent = (frame / 60).toFixed(2).replace('.', ',') + ' s';
  const active = !!cloth?.active;
  el('contact').disabled = el('force').disabled = !active;
  el('contact').setAttribute('aria-pressed', String(active && show));
  el('contact').textContent = !active ? 'Sin perfil' : show ? 'Activa' : 'Inactiva';
  el('force').setAttribute('aria-pressed', String(forced));
  el('force').textContent = forced ? 'Soltar pliegue' : 'Forzar pliegue';
  el('status').textContent = !active ? 'VRM 1.0 · Física del archivo' :
    show ? 'Ara Cloth · Perfil del archivo' : 'VRM 1.0 · Sin corrección de tela';
  el('explain').textContent = active ? 'Entrada y Vista cuentan pares demasiado próximos en la superficie de simulación. Ajuste incluye la separación del cuerpo.' :
    'No se encontró un perfil compatible. El visor mantiene los resortes que tenga el archivo.';
  document.querySelector('table').hidden = !active;
  for (const [i, s] of (cloth?.last?.stats ?? []).entries()) {
    const tr = rows.rows[i] ?? rows.insertRow();
    const values = [labels[s.zone], s.before, show ? s.after : s.before, (show ? s.correctionMm : 0).toFixed(2) + ' mm'];
    values.forEach((value, k) => (tr.cells[k] ?? tr.insertCell()).textContent = value);
  }
}
function tick() {
  poseAvatar(avatar.humanoid, ++frame / 60, 0, undefined, views[motion]);
  avatar.update(1 / 60);
}
function loop(now) {
  if (!playing) return;
  elapsed += Math.min(.05, Math.max(0, (now - last) / 1000));
  last = now;
  while (elapsed >= 1 / 60) { tick(); elapsed -= 1 / 60; }
  report(); draw();
  ticket = requestAnimationFrame(loop);
}
function play(enabled) {
  cancelAnimationFrame(ticket);
  playing = enabled;
  el('play').textContent = playing ? 'Ⅱ Pausar' : '▶ Iniciar';
  if (playing) { last = performance.now(); elapsed = 0; ticket = requestAnimationFrame(loop); }
}
function start(index, autoplay = true) {
  play(false);
  frame = 0;
  motion = index;
  select('gaits', motion);
  cloth?.reset();
  avatar.humanoid.resetNormalizedPose();
  poseAvatar(avatar.humanoid, 0);
  avatar.update(0);
  cloth?.reset();
  avatar.scene.updateMatrixWorld(true);
  avatar.springBoneManager?.reset();
  avatar.update(1 / 60);
  report(); draw(); play(autoplay);
}
async function open(bytes, index = -1) {
  const id = ++version;
  el('notice').textContent = 'Abriendo…';
  play(false);
  try {
    const { doc } = readGLB(bytes);
    if (doc.images?.some(img => img.uri != null) || doc.extensions?.VRMC_vrm?.specVersion !== '1.0')
      throw Error('Usa un VRM 1.0 con las imágenes incluidas.');
    const gltf = await loader.parseAsync(bytes, '');
    if (version !== id) { VRMUtils.deepDispose(gltf.scene); return; }
    const next = gltf.userData.vrm;
    if (!next) throw Error('VRM incompatible');
    const boneY = key => next.humanoid.getRawBoneNode(key).getWorldPosition(new Vector3()).y;
    const head = boneY('head'), hips = boneY('hips');
    if (avatar) { cloth?.dispose(); scene.remove(avatar.scene); VRMUtils.deepDispose(avatar.scene); }
    avatar = next;
    neck = head; waist = hips;
    scene.add(avatar.scene);
    avatar.scene.traverse(m => { if (m.isSkinnedMesh) m.frustumCulled = false; });
    cloth = attachCloth(gltf);
    rows.replaceChildren();
    show = true; forced = false;
    ui.forEach(b => b.disabled = false);
    el('name').textContent = avatar.meta.name;
    select('assets', index);
    el('notice').textContent = '';
    focus(0);
    start(0, false);
  } catch (e) { if (id === version) el('notice').textContent = e.message; }
}
function upload(file) {
  if (!file) return;
  if (file.size > 96 * 1024 * 1024) { el('notice').textContent = 'El máximo es 96 MiB.'; return; }
  file.arrayBuffer().then(bytes => open(bytes));
}
el('file').onchange = e => { upload(e.target.files[0]); e.target.value = ''; };
el('open').onclick = () => el('file').click();
document.ondragover = e => e.preventDefault();
document.ondrop = e => { e.preventDefault(); upload(e.dataTransfer.files[0]); };
el('play').onclick = () => play(!playing);
el('step').onclick = () => { play(false); tick(); report(); requestDraw(); };
el('contact').onclick = () => { cloth.show(show = !show); report(); draw(); };
el('force').onclick = () => { cloth.pressure((forced = !forced) ? 1 : 0); report(); draw(); };
[...el('gaits').children].forEach((b, i) => b.onclick = () => start(i));
[...el('lens').children].forEach((b, i) => b.onclick = () => focus(i));
ui.concat(el('contact'), el('force')).forEach(b => b.disabled = true);
for (const [i, entry] of window.vrmExamples.entries()) {
  const button = document.createElement('button');
  button.textContent = entry.label;
  button.onclick = () => {
    const raw = atob(entry.encoded), bytes = new Uint8Array(raw.length);
    for (let j = 0; j < bytes.length; j++) bytes[j] = raw.charCodeAt(j);
    open(bytes.buffer, i);
  };
  el('assets').append(button);
}
el('assets').firstElementChild?.click();
