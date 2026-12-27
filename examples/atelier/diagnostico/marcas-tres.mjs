/** Independent glTF player. No Ara-specific material, pose, cloth or geometry overrides. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

window.checkMarks = async ({ settings, regions }) => {
  const { angles, height, panel, span, z, clip } = settings;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(panel * angles.length, height);
  renderer.setClearColor(0xf0f3f8);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setScissorTest(true);
  const w = span * panel / height;
  const camera = new THREE.OrthographicCamera(-w / 2, w / 2, span / 2, -span / 2, 0.1, 10);
  camera.position.set(0, z, 4);
  camera.updateMatrixWorld();
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(-0.4, 0.7, 1);
  const fill = new THREE.HemisphereLight(0xffffff, 0x9bacc9, 1.85);
  scene.add(key, fill);
  const files = document.querySelector('input').files;
  const screens = {};
  const round = (n) => +n.toFixed(2);
  const loader = new GLTFLoader();
  let report;
  for (let file = 0; file < 2; file++) {
    const gltf = await loader.parseAsync(await files[file].arrayBuffer(), '');
    const actor = gltf.scene;
    scene.add(actor);
    const mixer = new THREE.AnimationMixer(actor);
    mixer.clipAction(gltf.animations.find((a) => a.name === clip)).play();
    mixer.setTime(settings.frame / 30);
    let dress;
    actor.traverse((obj) => { if (obj.isSkinnedMesh && obj.material.name === 'Dress') dress = obj; });
    if (!dress?.material.isMeshBasicMaterial || dress.material.map.colorSpace !== THREE.SRGBColorSpace)
      throw Error('Expected an unlit glTF material with an sRGB colour texture');
    const project = (point, i) => {
      const p = point.applyMatrix4(dress.matrixWorld).project(camera);
      return [round((i + (1 + p.x) / 2) * panel), round((1 - p.y) * height / 2)];
    };
    const vertex = (id) => dress.getVertexPosition(id, new THREE.Vector3());
    const bounds = [];
    const draw = async (name) => {
      for (const [i, angle] of angles.entries()) {
        renderer.setViewport(i * panel, 0, panel, height);
        renderer.setScissor(i * panel, 0, panel, height);
        actor.rotation.y = -THREE.MathUtils.degToRad(angle);
        renderer.render(scene, camera);
        if (name === 'on') bounds.push(regions.map(({ vertices, centre }) => {
          const pts = vertices.map((id) => project(vertex(id), i));
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
          const ref = new THREE.Vector3();
          centre.ids.forEach((v, k) => ref.addScaledVector(vertex(v), centre.weights[k]));
          return { centre: project(ref, i), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
        }));
      }
      screens[name] = renderer.domElement.toDataURL('image/png').split(',')[1];
    };
    await draw(file ? 'on' : 'base');
    if (file) {
      report = { version: THREE.REVISION, material: dress.material.type, map: dress.material.map.colorSpace, bounds };
      key.intensity = fill.intensity = 0;
      await draw('off');
      // An ID pass, after both colour measurements. Keep occluders and skinning intact.
      renderer.setClearColor(0);
      actor.traverse((obj) => {
        if (!obj.isMesh) return;
        const { side } = obj.material;
        obj.material.map?.dispose();
        obj.material.dispose();
        obj.material = new THREE.MeshBasicMaterial({ color: obj === dress ? 0xffffff : 0, side });
      });
      await draw('mask');
    }
    mixer.stopAllAction();
    scene.remove(actor);
    actor.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.geometry.dispose();
      obj.material.map?.dispose();
      obj.material.dispose();
    });
  }
  renderer.dispose();
  return { screens, report };
};
