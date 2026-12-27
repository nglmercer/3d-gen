import { openLab, type Source } from './lab';

declare const workerSource: string;
declare const demos: { label: string; encoded: string; name: string; native?: boolean; styleProfile?: Source['styleProfile'] }[];

function decode(encoded: string) {
  const binary = atob(encoded), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
window.addEventListener('pagehide', event => { if (!event.persisted) URL.revokeObjectURL(workerUrl); });
try {
  openLab({
    standalone: true, spanish: true, worker: () => new Worker(workerUrl),
    cameraUrl: './avatar-camera.js',
    sources: demos.map(({ label, encoded, name, native, styleProfile }) => ({
      label, native, styleProfile,
      meta: { name, author: 'nglmercer', thirdPartyLicenses: 'Lantern pack by nglmercer (MIT). MakeHuman assets (CC0 1.0).' },
      load: async () => decode(encoded),
    })),
  });
} catch (e) {
  document.body.innerText = 'Este visor necesita WebGL 2. ' + String(e);
}
