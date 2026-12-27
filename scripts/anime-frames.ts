/** Browser side of anime-benchmark.ts. Measure the same camera, idle clip and completed frames for every GLB. */
import { AnimationMixer, HemisphereLight, Mesh, PerspectiveCamera, REVISION, Scene, Texture, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface Sample { loadMs: number; frames: number; elapsedMs: number; fps: number; triangles: number }
export type FrameReport = Awaited<ReturnType<typeof measure>>;

export async function measure(names: string[]) {
  const view = new WebGLRenderer({ antialias: false });
  view.setSize(480, 640);
  document.body.append(view.domElement);
  const gl = view.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  const loader = new GLTFLoader();
  const camera = new PerspectiveCamera(34, 480 / 640, 0.1, 10);
  camera.position.set(0, 0.85, 3.2);
  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0x808080, 2.8));
  const nextFrame = () => new Promise(requestAnimationFrame);
  const pixel = new Uint8Array(4);
  const samples: Record<string, Sample[]> = {};
  for (const name of names) samples[name] = [];

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < names.length; i++) {
      const name = names[(i + 2 * pass) % names.length];
      const data = await (await fetch('/' + name + '.glb')).arrayBuffer();
      const start = performance.now();
      const actor = await loader.parseAsync(data, '');
      const loadMs = performance.now() - start;
      scene.add(actor.scene);
      const mixer = new AnimationMixer(actor.scene);
      mixer.clipAction(actor.animations.find((clip) => clip.name === 'Idle')!).play();
      const draw = async (time: number) => {
        await nextFrame();
        mixer.setTime(time);
        view.render(scene, camera);
        // A one-pixel readback waits for the draw. Count completed frames, not just queued commands.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      };
      for (let j = 0; j < 4; j++) await draw(j / 60);
      const t0 = performance.now();
      let frames = 0, elapsedMs = 0;
      do {
        await draw(elapsedMs / 1000);
        elapsedMs = performance.now() - t0;
        frames++;
      } while (elapsedMs < 1800);
      const fps = frames * 1000 / elapsedMs;
      samples[name].push({ loadMs: +loadMs.toFixed(2), frames, elapsedMs: +elapsedMs.toFixed(2), fps: +fps.toFixed(2), triangles: view.info.render.triangles });
      mixer.stopAllAction();
      mixer.uncacheRoot(actor.scene);
      scene.remove(actor.scene);
      actor.scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        for (const material of [object.material].flat()) {
          for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
          material.dispose();
        }
      });
    }
  }
  view.dispose();
  return { renderer, browser: navigator.userAgent, three: REVISION, viewport: [480, 640], samples };
}
