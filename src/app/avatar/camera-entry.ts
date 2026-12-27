/** Separate entry for scripts/avatar-camera.mjs. The main app owns the stream. */
import { FaceLandmarker } from '@mediapipe/tasks-vision';

declare const ARA_LANDMARKER_MODEL: string;
declare const ARA_LANDMARKER_LOADER: string;
declare const ARA_LANDMARKER_WASM: string;

type Sample = { scores: Record<string, number>; matrix?: number[] };

function decode(base64: string) {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function createDetector() {
  const loader = URL.createObjectURL(new Blob([decode(ARA_LANDMARKER_LOADER)], { type: 'text/javascript' }));
  const binary = URL.createObjectURL(new Blob([decode(ARA_LANDMARKER_WASM)], { type: 'application/wasm' }));
  try {
    return await FaceLandmarker.createFromOptions({ wasmLoaderPath: loader, wasmBinaryPath: binary }, {
      baseOptions: { modelAssetBuffer: decode(ARA_LANDMARKER_MODEL), delegate: 'CPU' },
      runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
    });
  } finally {
    URL.revokeObjectURL(loader);
    URL.revokeObjectURL(binary);
  }
}

// MediaPipe installs its WASM module factory globally while initializing. If
// the user restarts immediately, wait for the previous initialization to exit.
let loading = Promise.resolve();
async function araCamera(video: HTMLVideoElement, onResult: (data: Sample | null) => void, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const pending = loading.then(() => {
    signal.throwIfAborted();
    return createDetector();
  });
  loading = pending.then(() => {}, () => {});
  const detector = await pending;
  if (signal.aborted) {
    detector.close();
    return;
  }

  let animation = 0, lastFrame = -1, lastDetection = -Infinity, stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    signal.removeEventListener('abort', stop);
    cancelAnimationFrame(animation);
    detector.close();
  }
  function tick(now: number) {
    if (stopped) return;
    animation = requestAnimationFrame(tick);
    if (document.hidden || video.readyState < 2 || !video.videoWidth ||
        now - lastDetection < 1000 / 15 - 1 || video.currentTime === lastFrame) return;
    lastDetection = now;
    lastFrame = video.currentTime;
    try {
      const result = detector.detectForVideo(video, now);
      const categories = result.faceBlendshapes[0]?.categories;
      if (!categories?.length) return onResult(null);
      const scores = Object.fromEntries(categories.map(c => [c.categoryName, c.score]));
      const matrix = result.facialTransformationMatrixes[0]?.data;
      onResult(matrix?.length === 16 ? { scores, matrix: Array.from(matrix) } : { scores });
    } catch (error) {
      stop();
      onResult(null);
      video.dispatchEvent(new ErrorEvent('error', { error }));
    }
  }
  signal.addEventListener('abort', stop, { once: true });
  animation = requestAnimationFrame(tick);
}

Object.assign(window, { araCamera });
