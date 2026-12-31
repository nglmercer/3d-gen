import './style.css';
import { parseRecipe, sceneId, type Recipe } from '../../generator/recipe';
import type { Result } from './worker';
import { createViewer } from './viewer';

const el = (id: string) => document.getElementById(id)!;
const input = (id: string) => el(id) as HTMLInputElement;
const form = el('design') as HTMLFormElement;
const kernelURL = new URL(import.meta.env.BASE_URL + 'scene-kernel.wasm', document.baseURI).href;
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const viewer = createViewer(document.querySelector('canvas')!, el('view') as HTMLSelectElement, el('doors'));
let request = 0;
function status(text: string) {
  el('status').textContent = text;
  input('save').disabled = input('recipe').disabled = !!text;
}
function update() {
  request++;
  const kind = new FormData(form).get('kind');
  for (const id of ['villa', 'coupe']) {
    const field = el(id) as HTMLFieldSetElement;
    field.disabled = field.hidden = id !== kind;
  }
  document.querySelector('h1')!.textContent = kind === 'villa' ? 'Coastal villa' : 'Touring coupé';
  if (!form.reportValidity()) return status('Check the highlighted setting.');
  const common = { kind, seed: input('seed').valueAsNumber, detail: input('detail').value };
  const recipe = parseRecipe(kind === 'villa'
    ? { ...common, bays: input('bays').valueAsNumber, cutaway: input('cutaway').checked }
    : { ...common, wheelbase: input('wheelbase').valueAsNumber, paint: input('paint').value });
  status('Building model…');
  worker.postMessage({ id: request, recipe, kernelURL });
}
function download(name: string, blob: Blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
worker.onmessage = async ({ data }: MessageEvent<Result>) => {
  const current = () => data.id === request;
  if (!current()) return;
  if ('error' in data) return status(data.error);
  const { recipe, bytes, backend, stats, fitsStage } = data;
  try {
    await viewer.show(bytes, recipe, current);
    if (!current()) return;
    el('engine').textContent = backend === 'wasm' ? 'Rust / WASM' : 'TypeScript';
    el('triangles').textContent = stats.triangles.toLocaleString('en');
    el('materials').textContent = String(stats.materials);
    el('size').textContent = (bytes.length / 1048576).toFixed(2) + ' MiB';
    el('compatibility').textContent = fitsStage ? 'Fits the 8 MiB Stage 3D import limit.' : 'Over 8 MiB. Select Draft for Stage 3D.';
    const name = sceneId(recipe).slice(4);
    el('save').onclick = () => download(name + '.glb', new Blob([bytes], { type: 'model/gltf-binary' }));
    el('recipe').onclick = () => download(name + '.json', new Blob([JSON.stringify(recipe, null, 2)], { type: 'application/json' }));
    status('');
  } catch (e) { if (current()) status((e as Error).message); }
};
worker.onerror = event => status(event.message || 'The generator worker could not start.');
el('reset').onclick = () => viewer.view();
form.onchange = update;
form.onsubmit = event => { event.preventDefault(); update(); };
input('load').onchange = async () => {
  const picker = input('load'), file = picker.files?.[0];
  picker.value = '';
  if (!file) return;
  const previous = ++request;
  try {
    if (file.size > 4096) throw Error('Choose a scene recipe file under 4 KiB.');
    const recipe: Recipe = parseRecipe(JSON.parse(await file.text()));
    if (previous !== request) return;
    form.querySelector<HTMLInputElement>(`[value="${recipe.kind}"]`)!.checked = true;
    for (const [key, value] of Object.entries(recipe)) {
      if (key === 'version' || key === 'kind') continue;
      if (typeof value === 'boolean') input(key).checked = value;
      else input(key).value = String(value);
    }
    update();
  } catch (e) { if (previous === request) status('Invalid recipe. ' + (e as Error).message); }
};
update();
