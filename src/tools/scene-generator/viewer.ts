import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { attachDetail } from '../../three/surface-detail';
import type { Recipe } from '../../generator/recipe';

/** Display only the decoded GLB so authoring geometry can never hide an export problem. */
export function createViewer(canvas: HTMLCanvasElement, picker: HTMLSelectElement, doors: HTMLElement) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(34, 1, 0.025, 250);
  const controls = new OrbitControls(camera, canvas);
  const studio = new RoomEnvironment(), pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.04, .1, 100, { size: 128 }).texture;
  studio.dispose();
  pmrem.dispose();
  const sun = new T.DirectionalLight('#ffe6c8', 3.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.autoUpdate = false;
  sun.shadow.bias = -0.00015;
  sun.shadow.radius = 3;
  const floor = new T.Mesh(new T.PlaneGeometry(200, 200), new T.ShadowMaterial({ opacity: 0.26 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(sun, sun.target, new T.HemisphereLight('#dcebff', '#ddbea5', 1.25), floor);
  let model: Awaited<ReturnType<typeof attachDetail>> | undefined, recipe: Recipe | undefined;
  const render = () => renderer.render(scene, camera);
  controls.addEventListener('change', render);
  // A named view moves only the camera. Door inspection also leaves the downloadable GLB unchanged.
  type Shot = [number, number, number, number, number, number, number];
  function cameras(next: Recipe): Record<string, Shot> {
    if (next.kind === 'coupe') return {
      Overview: [4.9, 2.45, 5.9, 0, .66, 0, 28],
      'Rear view': [-5, 2.45, -5.6, 0, .66, 0, 28],
      Dashboard: [0, 1.072, -.739, 0, .704, .295, 54],
      'Side view': [5.8, 1.3, 0, 0, .68, 0, 32],
    };
    const shots: Record<string, Shot> = {
      Overview: next.cutaway ? [6.4, 22.4, 26, 0, .65, 2, 36] : [16, 11, 29, 0, 2, 2, 35],
      Terrace: [1.4, 1.95, 7.6, 0, 1.35, -1, 55],
      Lounge: [-.14, 1.65, 3.21, -4.72, 1.2, -1.35, 56],
      Kitchen: [.7, 1.72, 3.25, 4.4, 1.3, -1, 60],
    };
    if (!next.cutaway) shots.Bedroom = [-2.96, 5.2, 2.11, .7, 4.82, -.5, 61];
    return shots;
  }
  function view(name = 'Overview') {
    if (!recipe) return;
    const [x, y, z, tx, ty, tz, fov] = cameras(recipe)[name];
    picker.value = name;
    controls.target.set(tx, ty, tz);
    camera.position.set(x, y, z);
    camera.fov = fov;
    if (name === 'Overview' || name.endsWith('view')) {
      camera.position.sub(controls.target).multiplyScalar(Math.max(1, 1.5 / camera.aspect)).add(controls.target);
    } else if (camera.aspect < 1.25) {
      camera.fov = Math.min(90, fov * 1.25 / camera.aspect);
    }
    camera.updateProjectionMatrix();
    controls.update();
    render();
  }
  function openDoors(open: boolean) {
    doors.setAttribute('aria-pressed', String(open));
    doors.textContent = open ? 'Close doors' : 'Open doors';
    model?.group.traverse(o => {
      if (o.userData.ara_role === 'door') o.rotation.y = open ? (o.userData.ara_side === 'left' ? -1.25 : 1.25) : 0;
    });
    sun.shadow.needsUpdate = true;
  }
  picker.onchange = () => view(picker.value);
  doors.onclick = () => { openDoors(doors.getAttribute('aria-pressed') !== 'true'); render(); };
  new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    view(picker.value);
  }).observe(canvas);

  return {
    view,
    async show(bytes: Uint8Array<ArrayBuffer>, next: Recipe, current: () => boolean) {
      const detail = await attachDetail(scene, bytes.buffer, { bytes: 64 << 20, draws: 400, triangles: 400_000, pixels: 8_000_000 });
      if (!current()) return detail.dispose();
      model?.dispose();
      const { group } = detail;
      const reset = recipe?.kind !== next.kind || (next.kind === 'villa' && recipe?.kind === 'villa' && recipe.cutaway !== next.cutaway);
      model = detail; recipe = next;
      group.traverse(o => {
        if (!(o instanceof T.Mesh)) return;
        o.castShadow = !o.material.transparent;
        o.receiveShadow = true;
        if (o.material.transparent) o.material.depthWrite = false;
      });
      const car = next.kind === 'coupe', radius = car ? 3.3 : 16;
      scene.environmentIntensity = car ? 1.15 : .55;
      floor.position.y = car ? -.005 : -1.54;
      sun.position.set(-radius, radius * 1.55, radius * .95);
      sun.shadow.normalBias = car ? .002 : .012;
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: .1, far: radius * 4 });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.needsUpdate = true;
      if (reset) {
        picker.replaceChildren(...Object.keys(cameras(next)).map(name => new Option(name, name)));
        picker.disabled = false;
        doors.hidden = !car;
      }
      if (car) openDoors(!reset && doors.getAttribute('aria-pressed') === 'true');
      if (reset) view(); else render();
    },
  };
}
