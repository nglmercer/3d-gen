import { openLab } from './lab';

declare const workerSource: string;
declare const demos: { label: string; encoded: string; name: string }[];

const workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
window.addEventListener('pagehide', event => { if (!event.persisted) URL.revokeObjectURL(workerUrl); });
try {
  openLab({
    standalone: true, spanish: true, worker: () => new Worker(workerUrl),
    cameraUrl: './avatar-camera.js',
    sources: demos.map(({ label, encoded, name }) => ({
      label,
      meta: { name, author: 'nglmercer', thirdPartyLicenses: 'Lantern pack by nglmercer (MIT). MakeHuman assets (CC0 1.0).' },
      load: async () => Uint8Array.from(atob(encoded), c => c.charCodeAt(0)),
    })),
  });
} catch (e) {
  document.body.innerText = 'Este visor necesita WebGL 2. ' + String(e);
}
