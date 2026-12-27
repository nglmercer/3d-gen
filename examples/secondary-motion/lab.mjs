import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { openAvatar, release } from './load.mjs';

const byId = id => document.getElementById(id);
const stage = byId('stage');
const message = byId('message');
const number = (value, digits) => value.toFixed(digits).replace('.', ',');

function unpack() {
  const data = JSON.parse(byId('data').textContent);
  for (const [name, encoded] of Object.entries(data)) {
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    const type = name === 'profile' ? 'application/json' : 'model/gltf-binary';
    byId(name).href = URL.createObjectURL(new Blob([bytes], { type }));
    data[name] = bytes.buffer;
  }
  return data;
}

function studio() {
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xfff6df, 2.15);
  key.position.set(3, 5, 4);
  const rim = new THREE.DirectionalLight(0xd8eaff, 1.55);
  rim.position.set(-2, 4, -4);
  scene.add(new THREE.HemisphereLight(0xfffaf4, 0xb2cfce, 1.9), key, rim);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const shade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  shade.addColorStop(0, '#22494466');
  shade.addColorStop(1, '#22494400');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.56),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  return scene;
}

async function start() {
  const files = unpack();
  const source = await new GLTFLoader().parseAsync(files.glb, '');
  const clip = source.animations.find(animation => animation.name === 'Turn');
  const tracks = ['chest', 'head'].map(name =>
    clip.tracks.find(track => track.name === name + '.quaternion').createInterpolant());
  // The GLB supplies only two driver tracks. Springs always come from the VRM.
  const names = ['Cordón izquierdo', 'Cordón derecho', 'Mechón izquierdo', 'Mechón derecho', 'Capa'];
  const views = ['rigid', 'dynamic'].map(name => ({ pane: byId(name) }));
  let current, vrm, measures, original, modelName, previewURL, profileURL;
  release(source.scene);
  const renderer = new THREE.WebGLRenderer({
    canvas: stage.querySelector('canvas'), antialias: true, alpha: true, powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setScissorTest(true);
  const scene = studio();

  const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 30);
  const projection = new THREE.Vector3();
  let angle = 35;

  function draw() {
    const area = stage.getBoundingClientRect();
    const close = byId('close').checked;
    const yaw = THREE.MathUtils.degToRad(angle);
    views.forEach(({ pane, model }, index) => {
      if (pane.hidden) return;
      const box = pane.getBoundingClientRect();
      if (!box.width || !box.height) return;
      for (const view of views) view.model.visible = view.model === model;
      const x = box.left - area.left, y = area.bottom - box.bottom;
      renderer.setViewport(x, y, box.width, box.height);
      renderer.setScissor(x, y, box.width, box.height);
      camera.aspect = box.width / box.height;
      const { size, center } = current;
      const half = close ? Math.max(size.y * 0.34, 0.25 * size.x / camera.aspect)
        : Math.max(size.y * 0.6, size.x * 0.54 / camera.aspect);
      const distance = half / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const target = center.y + (close ? size.y * 0.19 : 0);
      camera.near = Math.max(distance * 0.01, 0.0001);
      camera.far = distance * 8;
      camera.updateProjectionMatrix();
      camera.position.set(center.x + distance * Math.sin(yaw), target + 0.085 * distance, center.z + distance * Math.cos(yaw));
      camera.lookAt(center.x, target, center.z);
      renderer.render(scene, camera);
      if (byId('tips').checked) {
        for (const { tips } of measures) {
          const { point, dot } = tips[index];
          projection.copy(point).project(camera);
          dot.style.left = 50 * (1 + projection.x) + '%';
          dot.style.top = 50 * (1 - projection.y) + '%';
        }
      }
    });
  }

  const hz = 60, last = Math.round(clip.duration * hz);
  const seek = byId('seek'), play = byId('play');
  seek.max = last;
  let frame = -1, request = 0;
  function pose(time) {
    current.drivers.forEach(({ rigid, dynamic, rest }, i) => {
      rigid.quaternion.fromArray(tracks[i].evaluate(time)).premultiply(rest);
      dynamic.quaternion.copy(rigid.quaternion);
    });
    vrm.scene.updateMatrixWorld(true);
  }

  // Rewind from the bind pose and integrate each fixed step, including on slider seeks.
  function show(target) {
    if (target === frame) return;
    if (frame < 0 || target < frame) {
      frame = 0;
      pose(0);
      vrm.springBoneManager.reset();
    }
    // Use the same one-second gravity lead-in as the baked one-shot.
    if (frame === 0 && target > 0) {
      for (let i = 0; i < hz; i++) vrm.update(1 / hz);
    }
    while (frame < target) {
      pose(++frame / hz);
      vrm.update(1 / hz);
    }
    scene.updateMatrixWorld(true);
    for (const { tips, value } of measures) {
      for (const tip of tips) tip.point.setFromMatrixPosition(tip.bone.matrixWorld);
      value.textContent = number(100 * tips[0].point.distanceTo(tips[1].point), 1) + ' cm';
    }
    seek.value = frame;
    byId('time').textContent = number(frame / hz, 2) + ' / ' + number(clip.duration, 2) + ' s';
    seek.setAttribute('aria-valuetext', number(frame / hz, 2) + ' segundos');
    byId('prev').disabled = frame === 0;
    byId('next').disabled = frame === last;
    draw();
  }

  function playing(active) {
    cancelAnimationFrame(request);
    request = 0;
    const label = active ? 'Pausar' : 'Reproducir';
    play.setAttribute('aria-label', label);
    play.title = label;
    play.querySelector('path').setAttribute('d', active ? 'M5 4h5v16H5zm9 0h5v16h-5z' : 'M6 3v18l15-9z');
    if (!active) return;
    if (frame === last) show(0);
    let previous = performance.now(), cursor = frame;
    function tick(now) {
      cursor += Math.max(now - previous, 0) * hz * Number(byId('rate').value) / 1000;
      previous = now;
      show(Math.min(last, Math.floor(cursor)));
      if (frame === last) playing(false);
      else request = requestAnimationFrame(tick);
    }
    request = requestAnimationFrame(tick);
  }
  play.onclick = () => playing(!request);
  const jump = target => { playing(false); show(target); };
  byId('prev').onclick = () => jump(frame - 1);
  byId('next').onclick = () => jump(frame + 1);
  byId('reset').onclick = () => jump(0);
  seek.oninput = () => jump(Number(seek.value));
  document.addEventListener('visibilitychange', () => { if (document.hidden) playing(false); });

  const modes = document.querySelectorAll('[data-mode]');
  for (const button of modes) button.onclick = () => {
    for (const item of modes) item.setAttribute('aria-pressed', String(item === button));
    for (const { pane } of views) pane.hidden = !['both', pane.id].includes(button.dataset.mode);
    draw();
  };
  const angles = document.querySelectorAll('[data-angle]');
  function rotate(degrees) {
    angle = (degrees % 360 + 360) % 360;
    for (const item of angles) item.setAttribute('aria-pressed', String(angle === +item.dataset.angle));
    draw();
  }
  for (const button of angles) button.onclick = () => rotate(+button.dataset.angle);
  let origin;
  stage.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    stage.setPointerCapture(event.pointerId);
    origin = { angle, x: event.clientX };
  };
  stage.onpointermove = event => {
    if (stage.hasPointerCapture(event.pointerId)) rotate(origin.angle - 0.55 * (event.clientX - origin.x));
  };
  byId('close').onchange = draw;
  byId('tips').onchange = event => {
    stage.classList.toggle('points', event.target.checked);
    draw();
  };
  const status = byId('status');
  const hint = status.textContent;
  const exampleHref = { vrm: byId('vrm').href, profile: byId('profile').href };
  async function load(bytes, name, json) {
    playing(false);
    byId('open').disabled = byId('example').disabled = true;
    status.textContent = 'Preparando el modelo…';
    delete status.dataset.error;
    try {
      const next = await openAvatar(bytes, json);
      const demo = bytes === files.vrm && !json;
      for (const view of views) {
        if (view.model) release(view.model);
        view.pane.querySelectorAll('.point').forEach(dot => dot.remove());
      }
      current = next;
      original = bytes;
      modelName = name;
      vrm = next.vrm;
      views[0].model = next.rigid;
      views[1].model = vrm.scene;
      scene.add(next.rigid, vrm.scene);
      byId('measures').replaceChildren();
      measures = next.tips.map(({ name, bones }, i) => {
        const line = document.createElement('div'), term = document.createElement('dt');
        const value = document.createElement('dd');
        term.textContent = demo ? names[i] : name;
        line.append(term, value);
        byId('measures').append(line);
        const tips = views.map(({ pane }, k) => {
          const dot = document.createElement('span');
          dot.className = 'point';
          pane.append(dot);
          return { dot, bone: bones[k], point: new THREE.Vector3() };
        });
        return { tips, value };
      });
      if (previewURL) URL.revokeObjectURL(previewURL);
      if (profileURL) URL.revokeObjectURL(profileURL);
      byId('glb').hidden = !demo;
      byId('profile').hidden = !demo && !json;
      byId('profile').href = json
        ? (profileURL = URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' })))
        : exampleHref.profile;
      byId('vrm').href = demo ? exampleHref.vrm :
        (previewURL = URL.createObjectURL(new Blob([next.data], { type: 'model/gltf-binary' })));
      byId('vrm').download = demo ? 'mannequin.vrm' : name.replace(/\.vrm$/i, '') + '-fisica.vrm';
      byId('example').hidden = byId('asset').hidden = demo;
      byId('asset').textContent = demo ? '' : name;
      status.textContent = demo ? hint : measures.length + ' cadenas. ' +
        (json ? 'Perfil aplicado en esta copia.' : 'Se usan los resortes del archivo.');
      frame = -1;
      show(39);
      rotate(angle);
    } finally {
      byId('open').disabled = byId('example').disabled = false;
    }
  }
  function warn(error) {
    status.dataset.error = '';
    status.textContent = error.message;
  }
  byId('file').onchange = async event => {
    const list = Array.from(event.target.files);
    event.target.value = '';
    if (!list.length) return;
    try {
      const avatar = list.find(f => /\.vrm$/i.test(f.name));
      const config = list.find(f => /\.json$/i.test(f.name));
      if (list.length !== Number(!!avatar) + Number(!!config)) throw Error('Elige un VRM y, opcionalmente, un perfil JSON.');
      const json = config ? JSON.parse(await config.text()) : undefined;
      await load(avatar ? await avatar.arrayBuffer() : original, avatar?.name ?? modelName, json);
    } catch (error) { warn(error); }
  };
  byId('open').onclick = () => byId('file').click();
  byId('example').onclick = () => load(files.vrm, 'mannequin.vrm').catch(warn);
  await load(files.vrm, 'mannequin.vrm');

  const layout = new ResizeObserver(() => {
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    draw();
  });
  layout.observe(stage);
  renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  message.hidden = true;
}

start().catch(error => {
  message.textContent = 'No se pudo abrir la escena. ' + error.message;
  console.error(error);
});
