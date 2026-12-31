import { createKernel, exportScene, generateScene, metrics, STAGE_LIMIT, type Recipe, type Kernel } from '../../generator';

async function loadKernel(url: string): Promise<Kernel> {
  // Optional build. Vite may return the app's HTML for missing public files.
  const response = await fetch(url);
  if (response.status === 404 || response.headers.get('Content-Type')?.startsWith('text/html')) return createKernel();
  if (!response.ok) throw Error('Could not load the scene kernel');
  return createKernel(new Uint8Array(await response.arrayBuffer()));
}
let loading: Promise<Kernel> | undefined;

export type Result = { id: number } & (
  { error: string } | {
    recipe: Recipe; backend: Kernel['backend']; bytes: Uint8Array<ArrayBuffer>; fitsStage: boolean;
    stats: ReturnType<typeof metrics>;
  }
);

self.onmessage = async ({ data }: MessageEvent<{ id: number; recipe: Recipe; kernelURL: string }>) => {
  const { id, recipe } = data;
  try {
    const kernel = await (loading ??= loadKernel(data.kernelURL));
    const scene = generateScene(recipe, kernel), bytes = exportScene(scene);
    const result: Result = { id, recipe, backend: kernel.backend, bytes, stats: metrics(scene), fitsStage: bytes.length <= STAGE_LIMIT };
    self.postMessage(result, { transfer: [bytes.buffer] });
  } catch (e) {
    self.postMessage({ id, error: (e as Error).message });
  }
};
