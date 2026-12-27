/** Browser-only integration probe. The plain player imports Three and its addons alone. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const check = (ok, reason) => { if (!ok) throw Error(reason); };
const now = () => performance.now();
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ms = (t) => Math.round(100 * (now() - t)) / 100;
let directory = 'work/';
const get = async (file) => {
  const response = await fetch(new URL(directory + file, import.meta.url), { cache: 'no-store' });
  check(response.ok, file);
  return response.arrayBuffer();
};
let player, renderer, scene, viewer;

export async function prepare(mode, v2, historical) {
  if (v2) directory = 'work/v2/';
  player = mode;
  let packMs, packSHA256;
  if (mode === 'builder') {
    viewer = window.ara.viewer;
    // Let the pending editor frame finish. The test advances the real Viewer from now on.
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = () => 0;
    await new Promise((resolve) => raf(resolve));
    window.requestAnimationFrame = raf;
    const { registerPack } = await import('../../../src/core/packs/index.ts');
    const { loadMocap } = await import('../../../src/core/anim/clips/mocap-store.ts');
    await loadMocap();
    if (v2) await import(/* @vite-ignore */ ['..', 'src', 'referencia.mts'].join('/'));
    const t = now();
    const file = historical ? 'work/v2/control.ara-pack.json' : '../pack/Aster.ara-pack.json';
    const pack = await fetch(new URL(file, import.meta.url), { cache: 'no-store' });
    check(pack.ok, file);
    const bytes = await pack.arrayBuffer();
    registerPack(new TextDecoder().decode(bytes));
    packMs = ms(t);
    // Keep checksum time out of the measured pack import.
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    packSHA256 = [...digest].map(x => x.toString(16).padStart(2, '0')).join('');
    ({ renderer, scene } = viewer);
    viewer.rootMotion = false;
    viewer.stageProps = false;
  } else {
    check(!window.ara, 'The plain player must be isolated');
    renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), antialias: true, preserveDrawingBuffer: true });
    scene = new THREE.Scene();
    scene.background = new THREE.Color('#18181b');
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    const key = new THREE.DirectionalLight('#fff4ea', 2.4);
    key.position.set(2, 4, 3);
    const rim = new THREE.DirectionalLight('#b8c8ff', 1.2);
    rim.position.set(-2.5, 3, -3);
    scene.add(key, rim);
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.1;
  }
  renderer.shadowMap.enabled = false;
  renderer.domElement.style.objectFit = 'contain';
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return { three: THREE.REVISION, graphics: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), packMs, packSHA256 };
}

async function openBuilder(item) {
  const { store, play } = window.ara;
  const t = now();
  const previous = store.current;
  store.replaceAll(item.params);
  while (store.current === previous || store.current?.params === undefined || store.current.params.bottom !== item.params.bottom ||
      Math.abs(store.current.height - item.height) > 1e-6 || store.current.params.top !== item.params.top) {
    check(now() - t < 100000, 'Builder timeout ' + item.key);
    await delay(10);
  }
  const mesh = viewer.mesh;
  const textures = mesh.material.flatMap((m) => Object.values(m).filter((v) => v?.isTexture));
  while (textures.some((tex) => !tex.image)) {
    check(now() - t < 100000, 'Texture timeout ' + item.key);
    await delay(10);
  }
  const loadMs = ms(t);
  check(!!viewer.skirtLegs === !!(item.sidecarBytes || item.hasHang), 'Unexpected SkirtLegs state');
  const pose = (name, frame) => {
    const id = name.toLowerCase();
    if (viewer.playing?.id !== id) play(id);
    check(viewer.playing?.id === id, 'Clip unavailable ' + name);
    // The UI normally follows wall time and fades between clips. Sample an exact frame instead.
    viewer.blendFrom = null;
    viewer.clipStart = 0;
    viewer.speed = 1;
    performance.now = () => frame * 1000 / 30;
    try { viewer.tick(); } finally { delete performance.now; }
  };
  return { mesh, loadMs, pose, close() {} };
}

async function openThree(item, clips) {
  const t = now();
  const source = await get(item.key + '.glb');
  const downloadMs = ms(t);
  const model = await new GLTFLoader().parseAsync(source, '');
  scene.add(model.scene);
  const loadMs = ms(t);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', source));
  check([...digest].map((x) => x.toString(16).padStart(2, '0')).join('') === item.sha256, 'Wrong GLB');
  check(model.animations.map((a) => a.name).join() === clips.join(), 'Clip mismatch');
  let mesh;
  model.scene.traverse((o) => { if (o.isSkinnedMesh && o.material.name === item.material) mesh = o; });
  check(mesh && !mesh.geometry.getAttribute('hang'), 'Missing standard garment');
  let correction, correctionMs;
  if (player === 'adjusted') {
    const start = now();
    const { attach } = await import('./correction.js');
    correction = await attach(model, mesh, await get(item.key + '.ara-cloth.json'), item.sha256);
    correctionMs = ms(start);
  }
  const mixer = new THREE.AnimationMixer(model.scene);
  let active;
  const pose = (clip, frame) => {
    if (active !== clip) {
      mixer.stopAllAction();
      mixer.clipAction(model.animations.find((a) => a.name === clip)).reset().play();
      active = clip;
    }
    mixer.setTime(frame / 30);
  };
  function close() {
    correction?.dispose();
    scene.remove(model.scene);
    model.scene.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        for (const v of Object.values(o.material)) if (v?.isTexture) v.dispose();
        o.material.dispose();
        o.skeleton?.dispose();
      }
    });
  }
  return { mesh, loadMs, downloadMs, correction, correctionMs, pose, close };
}

export async function measure(spec, item, path, captureFeedback = false) {
  const submit = (name, body) => fetch(path + '/' + name, { method: 'POST', body });
  const ids = new Uint32Array(await get(item.key + '.ids'));
  const rest = new Float32Array(await get(item.key + '.rest'));
  const { width, height, span, centerY, yaw, distance } = spec.camera;
  const x = 0.5 * span * width / height;
  const camera = new THREE.OrthographicCamera(-x, x, span / 2, -span / 2, 0.01, 100);
  const a = yaw * Math.PI / 180;
  camera.position.set(distance * Math.sin(a), centerY, distance * Math.cos(a));
  camera.lookAt(0, centerY, 0);
  const run = viewer ? await openBuilder(item) : await openThree(item, spec.clips);
  renderer.setSize(width, height, false);
  const { mesh } = run;
  const names = mesh.skeleton.bones.map((b) => b.name);
  check(names.join() === item.bones.join(), 'Skeleton order');
  check(Object.keys(mesh.morphTargetDictionary).join() === item.targets.join(), 'Facial targets');
  check(ids.length === item.vertices && rest.length === item.vertices * 3, 'Trace length');
  const joints = item.joints.map((j) => mesh.skeleton.bones[names.indexOf(j)]);
  for (let i = 0; i < rest.length; i++) {
    const j = ids[Math.floor(i / 3)] * 3 + (i % 3);
    check(Math.abs(mesh.geometry.attributes.position.array[j] - rest[i]) < 1e-6, 'Vertex order');
  }

  const gl = renderer.getContext();
  if (captureFeedback) {
    const { feedback } = await import('./feedback.js');
    return feedback({ run, viewer, scene, camera, renderer, spec, submit, ids });
  }
  const pixel = new Uint8Array(4);
  function draw(frame, name = 'Run') {
    const t = now();
    run.pose(name, frame);
    renderer.render(scene, camera);
    // Include completion of the GPU work. Timing gl.draw calls alone mostly measures queue submission.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return ms(t);
  }
  let firstFrameMs;
  const frameMs = [];
  if (!spec.traceOnly) {
    firstFrameMs = draw(0);
    draw(1);
    for (let frame = 0; frame < 22; frame++) {
      if (spec.draft && ![12, 21].includes(frame)) continue;
      frameMs.push(draw(frame));
      if (frame === 12 || frame === 21) {
        const blob = await new Promise((resolve) => renderer.domElement.toBlob(resolve, 'image/png'));
        await submit(frame, blob);
      }
    }
    if (spec.v2) {
      draw(0, 'Reference');
      await submit('reference', await new Promise((resolve) => renderer.domElement.toBlob(resolve, 'image/png')));
    }
  }
  check(!gl.isContextLost() && gl.getError() === gl.NO_ERROR, 'WebGL failure');
  // vertexPosition is Viewer's CPU counterpart to the enabled shader. Also sample raw LBS from
  // the exact same builder bones so any live-animation / baked-animation differences stay visible.
  const count = spec.frames.length * (ids.length + joints.length) * 3;
  const points = new Float32Array(count);
  const raw = viewer ? new Float32Array(count) : undefined;
  const v = new THREE.Vector3();
  let cursor = 0;
  for (const [name, frame] of spec.frames) {
    run.pose(name, frame);
    scene.updateMatrixWorld(true);
    mesh.skeleton.update();
    for (const id of ids) {
      if (run.correction) run.correction.getVertexPosition(mesh, id, v).toArray(points, cursor);
      else mesh.getVertexPosition(id, v).toArray(raw ?? points, cursor);
      if (viewer) viewer.vertexPosition(id, v).toArray(points, cursor);
      cursor += 3;
    }
    for (const joint of joints) {
      joint.getWorldPosition(v).toArray(points, cursor);
      if (raw) v.toArray(raw, cursor);
      cursor += 3;
    }
  }
  check(cursor === count, 'Incomplete pose trace');
  run.close();
  await submit(player, points);
  if (raw) await submit('raw', raw);
  return { loadMs: run.loadMs, downloadMs: run.downloadMs, correctionMs: run.correctionMs, firstFrameMs, frameMs };
}

// One warm-up per GLB, then a balanced Latin square. Every file occupies every ordinal once,
// and each other candidate is its immediate predecessor exactly once within the measured rows.
export async function loadCosts(files) {
  check(player === 'cost' && files.length === 4, 'Expected four inputs');
  const results = [];
  const order = [[0, 1, 2, 3], [0, 1, 3, 2], [1, 2, 0, 3], [2, 3, 1, 0], [3, 0, 2, 1]];
  for (const [pass, row] of order.entries()) {
    for (const i of row) {
      const { key, sha256, clips, glbBytes } = files[i];
      const run = await openThree({ key, sha256, material: 'Dress' }, clips);
      check(run.mesh.morphTargetInfluences.length === 34, 'Target count ' + key);
      const { loadMs, downloadMs } = run;
      results.push({ key, pass, sha256, glbBytes, loadMs, downloadMs, parseMs: +(loadMs - downloadMs).toFixed(2) });
      run.close();
    }
  }
  return results;
}
