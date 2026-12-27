import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const byId = id => document.getElementById(id);
const stage = byId('stage'), message = byId('message');
const report = JSON.parse(byId('report').textContent);
const { frames, fps } = report, last = frames.length - 1;
const seek = byId('seek'), play = byId('play');
const panes = [byId('input'), byId('contact')];
const decimal = n => n.toFixed(2).replace('.', ',');
const pairs = n => n + (n === 1 ? ' par' : ' pares');
const peak = frames.reduce((best, frame, i) => {
  const prev = frames[best];
  return frame.before > prev.before || (frame.before === prev.before && frame.strength > prev.strength) ? i : best;
}, 0);
let current = -1, playback = 0, refresh = () => {};

function show(index) {
  if (index === current) return;
  current = index;
  const { time, before, after, correctionMm } = frames[index];
  seek.value = index;
  seek.setAttribute('aria-valuetext', decimal(time) + ' segundos');
  byId('cursor').style.left = 100 * index / last + '%';
  byId('prev').disabled = index === 0;
  byId('next').disabled = index === last;
  byId('time').textContent = decimal(time) + ' / ' + decimal(frames[last].time) + ' s';
  byId('frame').textContent = 'Fotograma ' + (index + 1) + ' de ' + frames.length;
  byId('before').textContent = pairs(before);
  byId('after').textContent = pairs(after);
  byId('correction').textContent = decimal(correctionMm) + ' mm';
  refresh();
}

function playing(active) {
  cancelAnimationFrame(playback);
  playback = 0;
  play.title = active ? 'Pausar' : 'Reproducir';
  play.setAttribute('aria-label', play.title);
  play.querySelector('path').setAttribute('d', active ? 'M5 4h5v16H5zm9 0h5v16h-5z' : 'M6 3v18l15-9z');
  if (!active) return;
  if (current === last) show(0);
  let position = current, previous = performance.now();
  function tick(now) {
    position += Math.max(0, now - previous) * fps * Number(byId('rate').value) / 1000;
    previous = now;
    show(Math.min(last, Math.floor(position)));
    if (current === last) playing(false);
    else playback = requestAnimationFrame(tick);
  }
  playback = requestAnimationFrame(tick);
}

function timeline() {
  document.title += ' · ' + report.title;
  byId('title').textContent = report.title;
  seek.max = last;
  const max = frames.reduce((n, f) => Math.max(n, f.before, f.after), 1);
  document.querySelectorAll('#chart polyline').forEach((line, i) => {
    const key = i ? 'after' : 'before';
    line.setAttribute('points', frames.map((f, j) => [1000 * j / last, 95 - 90 * f[key] / max].join(',')).join(' '));
  });
  const jump = index => { playing(false); show(index); };
  byId('prev').onclick = () => jump(current - 1);
  byId('next').onclick = () => jump(current + 1);
  byId('peak').onclick = () => jump(peak);
  seek.oninput = () => jump(Number(seek.value));
  play.onclick = () => playing(!playback);
  document.addEventListener('visibilitychange', () => { if (document.hidden) playing(false); });
  const modes = document.querySelectorAll('[data-mode]');
  for (const button of modes) button.onclick = () => {
    for (const item of modes) item.setAttribute('aria-pressed', String(button === item));
    for (const pane of panes) pane.hidden = !['both', pane.id].includes(button.dataset.mode);
    refresh();
  };
  const start = parseFloat(new URLSearchParams(location.search).get('time'));
  show(Number.isFinite(start) ? THREE.MathUtils.clamp(Math.round(start * fps), 0, last) : peak);
}

function unpack() {
  const model = byId('model');
  const text = model.textContent;
  model.remove();
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text).buffer;
  const decoded = atob(text), bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = decoded.charCodeAt(i);
  return bytes.buffer;
}

function setupCamera(canvas, scene) {
  const distance = Math.max(2, report.height * 4);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.001, 3 * distance);
  const orbit = new OrbitControls(camera, canvas);
  orbit.target.fromArray(report.focus);
  camera.position.fromArray(report.camera).setLength(distance).add(orbit.target);
  orbit.minZoom = 0.15;
  orbit.maxZoom = 8;
  orbit.update();
  orbit.saveState();
  orbit.addEventListener('change', () => refresh());
  byId('in').onclick = () => orbit.dollyIn(0.8);
  byId('out').onclick = () => orbit.dollyOut(0.8);
  byId('reset').onclick = () => orbit.reset();
  canvas.onkeydown = event => {
    const step = Math.PI / 24;
    switch (event.key) {
      case 'ArrowLeft': orbit.rotateLeft(step); break;
      case 'ArrowRight': orbit.rotateLeft(-step); break;
      case 'ArrowUp': orbit.rotateUp(step); break;
      case 'ArrowDown': orbit.rotateUp(-step); break;
      default: return;
    }
    event.preventDefault();
  };
  const key = new THREE.DirectionalLight(0xfff9ee, 2.6);
  key.position.set(-4, 5, 3);
  camera.add(key, key.target);
  scene.add(camera, new THREE.HemisphereLight(0xf3faff, 0x9ba9bc, 1.75));
  const relief = new THREE.MeshStandardMaterial({ color: 0xc1ced9, side: THREE.DoubleSide, flatShading: true });
  byId('relief').onclick = event => {
    scene.overrideMaterial = scene.overrideMaterial ? null : relief;
    event.currentTarget.setAttribute('aria-pressed', String(!!scene.overrideMaterial));
    refresh();
  };
  return camera;
}

async function start() {
  const canvas = stage.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setScissorTest(true);
  const manager = new THREE.LoadingManager().setURLModifier(url => {
    if (!/^(blob:|data:)/i.test(url)) throw Error('No se permiten recursos externos.');
    return url;
  });
  const model = await new GLTFLoader(manager).parseAsync(unpack(), '');
  const scene = new THREE.Scene(), camera = setupCamera(canvas, scene);
  scene.add(model.scene);
  if (report.hiddenNodes.length) {
    const layers = report.hiddenNodes.map(name => model.scene.getObjectByName(name));
    if (layers.some(node => !node?.isMesh)) throw Error('Falta una capa de la vista.');
    const reveal = byId('reveal');
    reveal.hidden = false;
    reveal.textContent = report.revealLabel;
    for (const node of layers) node.visible = false;
    reveal.onclick = () => {
      const visible = !layers[0].visible;
      for (const node of layers) node.visible = visible;
      reveal.setAttribute('aria-pressed', String(visible));
      refresh();
    };
  }
  const mixer = new THREE.AnimationMixer(model.scene);
  const actions = ['Input', 'Contact'].map(name => {
    const clip = THREE.AnimationClip.findByName(model.animations, name);
    if (!clip) throw Error('Falta la animación ' + name);
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    return action;
  });

  function draw() {
    const bounds = stage.getBoundingClientRect();
    panes.forEach((pane, index) => {
      if (pane.hidden) return;
      const box = pane.getBoundingClientRect(), { width, height } = box;
      if (!width || !height) return;
      const x = box.left - bounds.left, y = bounds.bottom - box.bottom;
      renderer.setViewport(x, y, width, height);
      renderer.setScissor(x, y, width, height);
      camera.top = report.height / 2;
      camera.bottom = -camera.top;
      camera.right = camera.top * width / height;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      // One rig, one camera, one texture set. Restore all tracked channels
      // before seeking each clip so the poses cannot bleed into one another.
      mixer.stopAllAction();
      actions[index].reset().play();
      mixer.setTime(frames[current].time);
      renderer.render(scene, camera);
    });
  }
  refresh = draw;
  const resize = () => {
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    refresh();
  };
  new ResizeObserver(resize).observe(stage);
  resize();
  message.hidden = true;
}

timeline();
start().catch(error => {
  message.textContent = 'No se pudo abrir la escena 3D. Comprueba que WebGL 2 esté disponible. ' + error.message;
  for (const button of document.querySelectorAll('header .tools button')) button.disabled = true;
  console.error(error);
});
