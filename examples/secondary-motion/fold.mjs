// An open sheet doubled back at the bottom. Both layers are part of the
// same indexed surface. Its moving hem approaches the pinned side in Press.
import { writeGLB } from '../../packages/secondary-motion/binary.mjs';
import { clothProfile } from '../../packages/secondary-motion/cloth-profile.mjs';

export function fold({ scale = 1, name = 'Swatch' } = {}) {
  const rows = [
    [.18,-.028],[.13,-.028],[.08,-.028],[.03,-.028],[-.02,-.028],
    [-.07,-.028],[-.12,-.028],[-.15,0],[-.12,.028],[-.07,.028],
    [-.02,.028],[.03,.028],[.08,.028],[.12,.028],[.13,.028],[.14,.028],
  ];
  const width = 11;
  const positions = [], colors = [], joints = [], weights = [], triangles = [], free = [];
  for (const [row,[y,z]] of rows.entries()) for (let x = 0; x < width; x++) {
    const id = free.length;
    const w = Math.min(1,Math.max(0,(row-8)/5));
    free.push(w);
    positions.push((x-5)*.033*scale, y*scale, (z+.005*Math.sin(x*1.5))*scale);
    colors.push(...(row >= 13 && row <= 14 ? [1,.64,.12] : row < 8 ? [.07,.20,.41] : [.015,.58,.46]));
    joints.push(0, w ? 1 : 0, 0, 0);
    weights.push(1-w,w,0,0);
    if (x && row) triangles.push(id-width-1,id-width,id, id-width-1,id,id-1);
  }
  // Keep the short decorative bands local. There is no special casing
  // of this mesh or its bone names in the solver.
  const panel = { mesh: name, indices: free.map((_,i) => i), inverseMass: free };
  const profile = { version: 1, patches: [{
    name: 'Fold', panels: [panel], thickness: .018*scale, rings: 2, triangles,
  }] };
  const data = [], accessors = [], bufferViews = [];
  let size = 0;
  function attr(values, type, index = false, bounds = false) {
    const raw = index ? Uint16Array.from(values) : Float32Array.from(values);
    const view = bufferViews.push({ buffer: 0, byteOffset: size, byteLength: raw.byteLength })-1;
    data.push(new Uint8Array(raw.buffer));
    size += raw.byteLength;
    const dim = { SCALAR:1, VEC3:3, VEC4:4, MAT4:16 }[type];
    const a = { type, componentType: index ? 5123 : 5126, count: raw.length/dim, bufferView: view };
    if (bounds) {
      const byAxis = Array.from({ length: dim }, (_,i) => raw.filter((_,j) => j%dim === i));
      a.min = byAxis.map(ns => Math.min(...ns));
      a.max = byAxis.map(ns => Math.max(...ns));
    }
    return accessors.push(a)-1;
  }
  const delta = -.052*scale;
  const identity = [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const doc = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0,1] }],
    nodes: [{ name, mesh: 0, skin: 0 },{ name: 'Anchor', children: [2] },{ name: 'Hem' }],
    skins: [{ joints: [1,2], skeleton: 1, inverseBindMatrices: attr([...identity,...identity],'MAT4') }],
    materials: [{ doubleSided: true, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: .8 } }],
    meshes: [{ primitives: [{ attributes: {
      POSITION: attr(positions,'VEC3',false,true), COLOR_0: attr(colors,'VEC3'),
      JOINTS_0: attr(joints,'VEC4',true), WEIGHTS_0: attr(weights,'VEC4'),
    }, indices: attr(triangles,'SCALAR',true), material: 0 }] }],
    animations: [{ name: 'Press', samplers: [{ input: attr([0,1,1.4,2.4],'SCALAR',false,true),
      output: attr([0,0,0, 0,0,delta, 0,0,delta, 0,0,0],'VEC3') }],
      channels: [{ sampler: 0, target: { node: 2, path: 'translation' } }] }],
    buffers: [{ byteLength: size }], bufferViews, accessors,
  };
  function adapter(root) {
    const { patches } = clothProfile(profile)(root);
    patches[0].stress = (xyz, amount) => {
      for (const [i, w] of free.entries()) xyz[3*i+2] += amount*delta*w;
    };
    return { patches, camera: [1,.38,.35], focus: [0,.02,0], height: .46*scale };
  }
  return { glb: writeGLB(doc,new Uint8Array(),data), profile, adapter };
}
