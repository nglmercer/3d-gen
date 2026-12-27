import {
  Box3, DirectionalLight, HemisphereLight, Mesh, OrthographicCamera, Scene, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { poseAvatar } from '../../../packages/secondary-motion/gesture.mjs';
import { createLiveContact, type ContactFrame, type LiveContact } from '../../../packages/secondary-motion/live-contact.mjs';
import type { FaceFrame } from './tracking';

export type Detail = 'hair' | 'hood' | 'cord' | 'skirt';

export const movements = ['turn', 'walk', 'run', 'extreme'] as const;
export type Movement = typeof movements[number];
export function createPreview(canvas: HTMLCanvasElement,
  inspect: (frame: number, contact: ContactFrame | null, failed: boolean) => void) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const camera = new OrthographicCamera(-1, 1, 1, -1, .01, 25);
  const scene = new Scene();
  const light = new DirectionalLight(0xfff5ef, 2.15);
  light.position.set(4, 6, 4);
  scene.add(new HemisphereLight(0xfffaff, 0xe0dcf0, 1.68), light);
  const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
  let avatar: VRM | undefined, closed = false;
  let yaw = 0, pitch = 0, zoom = 1, body = false;
  let detail: Detail | undefined;
  let clearHood = true, height = 0;
  const backHair = new Set<Object3D>();
  function showLayers() {
    for (const mesh of backHair) mesh.visible = !clearHood || detail !== 'hood';
    request();
  }
  let expr = '', vowel = '', live: FaceFrame | undefined;
  let stride = 0, animation = false, tick = 0, last = 0, until = 0, raf = 0;
  let motion: Movement = 'turn', paused = false;
  let contact: LiveContact | null = null, failed = false;
  let solve = true, pressure = 0;
  function disableContact(e: unknown) {
    console.warn('Cloth preview unavailable', e);
    contact?.reset();
    contact = null;
    failed = true;
  }
  function sample() {
    if (!avatar) return;
    let result: ContactFrame | null = null;
    if (contact) {
      avatar.scene.updateMatrixWorld(true);
      try { result = contact.sample(); }
      catch (e) { disableContact(e); }
    }
    inspect(tick, result, failed);
  }
  const hips = new Vector3(), chest = new Vector3();
  const anchor = new Vector3(), center = new Vector3(), offset = new Vector3();

  // Move the observer around the rig. An orbit gesture should not accelerate the springs.
  function cameraPose() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    // Leave the shoes above the view buttons, even on short mobile canvases.
    const bottom = Math.min(82, h * .18);
    const mid = (height || 1.65) * .5;
    const headroom = height - anchor.y;
    let halfHeight = body ? mid / (1 - 2 * bottom / h) : Math.max(.296, headroom * 1.26);
    center.set(0, body ? mid : anchor.y - Math.max(.005, .225 - headroom), 0);
    if (detail) {
      const unit = anchor.y - hips.y;
      if (detail === 'skirt') {
        center.copy(hips); center.y -= unit * .18;
        halfHeight = .75 * unit;
      } else if (detail === 'hair') {
        center.copy(anchor); center.y -= .13 * unit;
        halfHeight = .63 * unit;
      } else {
        center.copy(chest); center.y += (anchor.y - chest.y) * (detail === 'hood' ? .40 : .18);
        halfHeight = (detail === 'hood' ? .49 : .39) * unit;
      }
    }
    const size = halfHeight / zoom;
    camera.right = size * Math.max(w / h, 1);
    camera.left = -camera.right;
    camera.top = size * Math.max(h / w, 1);
    camera.bottom = -camera.top;
    camera.position.copy(center).add(offset.setFromSphericalCoords(4, Math.PI / 2 - pitch, yaw));
    camera.lookAt(center);
    camera.updateProjectionMatrix();
  }

  function expression() {
    const em = avatar?.expressionManager;
    em?.resetValues();
    if (live) {
      for (const [name, weight] of Object.entries(live.weights)) em?.setValue(name, weight);
    } else {
      if (expr) em?.setValue(expr, 1);
      if (vowel) em?.setValue(vowel, .9);
    }
  }
  function update(dt: number) {
    if (!avatar) return;
    contact?.restore();
    poseAvatar(avatar.humanoid, tick / 60, stride, live, motion);
    expression();
    avatar.update(dt);
    if (!dt) {
      avatar.scene.updateMatrixWorld(true);
      avatar.springBoneManager?.reset();
      contact?.reset();
    }
    sample();
  }
  function rewind(mode: Movement) {
    motion = mode;
    tick = elapsed = 0;
    last = performance.now();
    paused = false;
    update(0);
    request(600);
  }
  // The solver integrates velocity once per update. Keep the same step on slower
  // machines as in the headless motion checks, without rendering extra frames.
  let elapsed = 0;
  const step = 1 / 60;
  function paint(now: number) {
    raf = 0;
    if (!avatar || closed || document.hidden) return;
    const advancing = animation || (!paused && now < until);
    if (advancing) {
      elapsed += Math.min(.05, Math.max(0, (now - last) / 1000));
      while (elapsed >= step) {
        if (animation) tick++;
        update(step);
        elapsed -= step;
      }
    }
    last = now;
    renderer.render(scene, camera);
    if (advancing) raf = requestAnimationFrame(paint);
  }
  function request(settle = 0) {
    if (closed) return;
    until = Math.max(until, performance.now() + settle);
    if (!raf) raf = requestAnimationFrame(paint);
  }
  const resize = new ResizeObserver(() => {
    renderer.setSize(Math.max(canvas.clientWidth, 1), Math.max(canvas.clientHeight, 1), false);
    cameraPose();
    request();
  });
  resize.observe(canvas);
  const visibility = () => { if (!document.hidden) request(200); };
  document.addEventListener('visibilitychange', visibility);
  let start: [number, number] | undefined;
  canvas.onpointerdown = e => { start = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
  canvas.onlostpointercapture = () => { start = undefined; };
  canvas.onpointermove = e => {
    if (!start) return;
    yaw -= (e.clientX - start[0]) * .009;
    pitch = Math.max(-1.55, Math.min(1.55, pitch + (e.clientY - start[1]) * .009));
    start = [e.clientX, e.clientY];
    cameraPose(); request();
    canvas.dispatchEvent(new Event('orbit'));
  };
  const scale = (factor: number) => {
    zoom = Math.min(2.8, Math.max(.55, zoom * factor));
    cameraPose(); request();
  };
  canvas.onwheel = e => { e.preventDefault(); scale(e.deltaY > 0 ? .9 : 1.1); };
  const release = () => {
    if (!avatar) return;
    contact?.reset();
    contact = null;
    scene.remove(avatar.scene);
    VRMUtils.deepDispose(avatar.scene);
    avatar = undefined;
  };
  return {
    async load(data: Uint8Array, current: () => boolean) {
      const gltf = await loader.parseAsync(data.slice().buffer, '');
      const vrm: VRM = gltf.userData.vrm;
      if (!vrm || closed || !current()) {
        VRMUtils.deepDispose(gltf.scene);
        if (!vrm) throw Error('VRM loader rejected this character.');
        return 0;
      }
      release();
      avatar = vrm;
      backHair.clear();
      // Hide only visible, separate rear hair meshes in the inspection view.
      // Keep joint transforms, colliders and all export buffers untouched.
      vrm.scene.traverseVisible(obj => {
        // Rest-pose bounds can be outside a close-up while the animated
        // vertices are inside it (e.g. eyes during a jogging torso drop).
        if ('isSkinnedMesh' in obj) obj.frustumCulled = false;
        if (!/hair.*(?:back|rear)|(?:back|rear).*hair/i.test(obj.name)) return;
        obj.traverseVisible(child => { if ('isMesh' in child) backHair.add(child); });
      });
      showLayers();
      elapsed = 0;
      scene.add(vrm.scene);
      vrm.scene.updateMatrixWorld(true);
      vrm.humanoid.getRawBoneNode('head')!.getWorldPosition(anchor);
      // Accessor bounds are available before the first render. Account for
      // tall hair without scanning every skinned vertex on each slider input.
      const bounds = new Box3();
      height = anchor.y;
      vrm.scene.traverseVisible(obj => {
        if (obj instanceof Mesh && obj.geometry.boundingBox)
          height = Math.max(height, bounds.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld).max.y);
      });
      if (height <= anchor.y || height > 1.6 * anchor.y) height = anchor.y * 1.1;
      vrm.humanoid.getRawBoneNode('hips')!.getWorldPosition(hips);
      const torso = vrm.humanoid.getRawBoneNode('chest') || vrm.humanoid.getRawBoneNode('spine');
      if (torso) torso.getWorldPosition(chest);
      else chest.copy(hips).lerp(anchor, .58);
      cameraPose();
      failed = false;
      try {
        contact = createLiveContact(vrm.scene, gltf.parser.json.extras?.araCloth);
        contact?.show(solve);
        contact?.pressure(pressure);
      } catch (e) { disableContact(e); }
      update(0);
      request(800);
      return gltf.parser.json.extensions.VRMC_springBone?.springs?.length ?? 0;
    },
    clothProfile() { return contact?.profile(); },
    canClearHood() { return backHair.size > 0; },
    clearHood(value: boolean) { clearHood = value; showLayers(); },
    angle(a: number, p = 0) { yaw = a; pitch = p; cameraPose(); request(); },
    focus(part: Detail) {
      detail = part; zoom = 1; showLayers();
      yaw = part === 'hair' || part === 'hood' ? Math.PI : 0;
      pitch = 0; cameraPose(); request();
    },
    frame(full: boolean) { detail = undefined; showLayers(); body = full; zoom = 1; cameraPose(); request(); },
    scale,
    expression(name: string, mouth: string) {
      expr = name; vowel = mouth; expression(); avatar?.expressionManager?.update(); request();
    },
    step(enabled: boolean) { stride = enabled ? .18 : 0; request(200); },
    rewind,
    animate(play: boolean) {
      animation = play;
      paused = !play;
      last = performance.now();
      elapsed = 0;
      request();
    },
    next() {
      if (animation || live) return;
      paused = true; tick++; update(step); request();
    },
    collision(active: boolean) {
      solve = active;
      contact?.show(active);
      request();
    },
    fold(amount: number) {
      pressure = amount;
      contact?.pressure(amount);
      if (contact) sample();
      request();
    },
    track(value?: FaceFrame) { live = value; paused = false; request(300); },
    close() {
      closed = true;
      cancelAnimationFrame(raf);
      resize.disconnect();
      document.removeEventListener('visibilitychange', visibility);
      release();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
