import {
  DirectionalLight, HemisphereLight, OrthographicCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import type { FaceFrame } from './tracking';

export function createPreview(canvas: HTMLCanvasElement) {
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
  let expr = '', vowel = '', live: FaceFrame | undefined;
  let animation = false, phase = 0, last = 0, until = 0, raf = 0;
  const anchor = new Vector3(), center = new Vector3(), offset = new Vector3();

  // Move the observer around the rig. An orbit gesture should not accelerate the springs.
  function cameraPose() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    // Leave the shoes above the view buttons, even on short mobile canvases.
    const bottom = Math.min(82, h * .18);
    const size = (body ? anchor.y * .55 / (1 - 2 * bottom / h) : .296) / zoom;
    center.set(0, body ? anchor.y * .55 : anchor.y - .063, 0);
    camera.right = size * Math.max(w / h, 1);
    camera.left = -camera.right;
    camera.top = size * Math.max(h / w, 1);
    camera.bottom = -camera.top;
    camera.position.copy(center).add(offset.setFromSphericalCoords(4, Math.PI / 2 - pitch, yaw));
    camera.lookAt(center);
    camera.updateProjectionMatrix();
  }

  function update(dt: number) {
    if (!avatar) return;
    if (animation) phase += dt;
    const t = phase * 2.85;
    const { humanoid, expressionManager: em } = avatar;
    const bone = humanoid.getNormalizedBoneNode.bind(humanoid);
    const x = live?.pitch ?? (animation ? .16 * Math.sin(t * 1.7) : 0);
    const y = live?.yaw ?? (animation ? .59 * Math.sin(t) : 0);
    const z = live?.roll ?? (animation ? .18 * Math.cos(t * 1.3) : 0);
    for (const [joint, share] of [['neck', .32], ['head', .68]] as const) {
      bone(joint)?.rotation.set(x * share, y * share, z * share, 'YXZ');
    }
    bone('spine')?.rotation.set(0, animation ? .23 * Math.sin(t * .81) : 0, animation ? .09 * Math.sin(t) : 0);
    bone('leftUpperArm')?.rotation.set(0, 0, -1.26);
    bone('rightUpperArm')?.rotation.set(0, 0, 1.26);
    em?.resetValues();
    if (live) {
      for (const [name, weight] of Object.entries(live.weights)) em?.setValue(name, weight);
    } else {
      if (expr) em?.setValue(expr, 1);
      if (vowel) em?.setValue(vowel, .9);
    }
    avatar.update(dt);
  }
  function paint(now: number) {
    raf = 0;
    if (!avatar || closed || document.hidden) return;
    const dt = Math.min(.05, Math.max(.001, (now - last) / 1000));
    last = now;
    update(dt);
    renderer.render(scene, camera);
    if (animation || now < until) raf = requestAnimationFrame(paint);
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
      scene.add(vrm.scene);
      vrm.scene.updateMatrixWorld(true);
      vrm.humanoid.getRawBoneNode('head')!.getWorldPosition(anchor);
      cameraPose();
      update(0);
      vrm.springBoneManager?.reset();
      request(800);
      return gltf.parser.json.extensions.VRMC_springBone?.springs?.length ?? 0;
    },
    angle(a: number, p = 0) { yaw = a; pitch = p; cameraPose(); request(); },
    frame(full: boolean) { body = full; zoom = 1; cameraPose(); request(); },
    scale,
    expression(name: string, mouth: string) { expr = name; vowel = mouth; request(); },
    animate(play: boolean) { animation = play; phase = 0; request(1100); },
    track(value?: FaceFrame) { live = value; request(300); },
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
