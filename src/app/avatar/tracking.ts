import { Euler, Matrix4 } from 'three';

export type FaceFrame = { pitch: number; yaw: number; roll: number; weights: Record<string, number> };
export type FaceResult = { scores: Record<string, number>; matrix?: number[] };
type Receive = (frame?: FaceFrame) => void;
type Camera = (video: HTMLVideoElement, onResult: (data: FaceResult | null) => void, signal: AbortSignal) => Promise<void>;
const channels = ['happy', 'angry', 'sad', 'surprised', 'relaxed', 'blink', 'blinkLeft', 'blinkRight',
  'aa', 'ee', 'ih', 'oh', 'ou', 'mouthSmile', 'mouthFrown', 'jawOpen', 'mouthPucker', 'browDownLeft',
  'browDownRight', 'browInnerUp', 'eyeWideLeft', 'eyeWideRight', 'eyeSquintLeft', 'eyeSquintRight'];
const bounded = (v: unknown, lo = 0, hi = 1) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0;

export function parseFrame(input: string): FaceFrame | undefined {
  if (typeof input !== 'string' || input.length > 4096) return;
  let f;
  try { f = JSON.parse(input); } catch { return; }
  if (!f || typeof f !== 'object' || Array.isArray(f)) return;
  const weights: Record<string, number> = {};
  for (const name of channels) if (Number.isFinite(f.weights?.[name])) weights[name] = bounded(f.weights[name]);
  if (![f.pitch, f.yaw, f.roll].some(Number.isFinite) && !Object.keys(weights).length) return;
  return { pitch: bounded(f.pitch, -.85), yaw: bounded(f.yaw, -1.4, 1.4), roll: bounded(f.roll, -.8, .8), weights };
}

export function cameraFrame({ scores: s, matrix }: FaceResult): FaceFrame {
  const rot = new Euler();
  if (matrix?.length === 16 && matrix.every(Number.isFinite))
    rot.setFromRotationMatrix(new Matrix4().fromArray(matrix), 'YXZ');
  const avg = (name: string) => (bounded(s[name + 'Left']) + bounded(s[name + 'Right'])) * .5;
  return {
    pitch: bounded(rot.x, -.75, .75), yaw: bounded(-rot.y, -1.25, 1.25), roll: bounded(-rot.z, -.7, .7),
    weights: {
      blinkLeft: bounded(s.eyeBlinkLeft * 1.25), blinkRight: bounded(s.eyeBlinkRight * 1.25),
      eyeWideLeft: bounded(s.eyeWideLeft), eyeWideRight: bounded(s.eyeWideRight),
      mouthSmile: avg('mouthSmile'), mouthFrown: avg('mouthFrown'),
      browDownLeft: bounded(s.browDownLeft), browDownRight: bounded(s.browDownRight),
      browInnerUp: bounded(s.browInnerUp),
      aa: bounded(s.jawOpen * 1.45) * (1 - bounded(s.mouthFunnel)), oh: bounded(s.mouthFunnel),
      ou: bounded(s.mouthPucker), ih: avg('mouthStretch'),
    },
  };
}

// The address is never read from a recipe, a URL or a downloaded model.
export function connectLocal(port: number, receive: Receive, onClose: () => void, signal: AbortSignal) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid port');
  if (signal.aborted) return;
  const ws = new WebSocket('ws://127.0.0.1:' + port);
  let stale: ReturnType<typeof setTimeout>;
  ws.onmessage = ({ data }) => {
    if (signal.aborted) return;
    const frame = parseFrame(data);
    if (!frame) return;
    clearTimeout(stale);
    stale = setTimeout(() => { if (!signal.aborted) receive(); }, 600);
    receive(frame);
  };
  ws.onclose = () => { clearTimeout(stale); if (!signal.aborted) onClose(); };
  signal.addEventListener('abort', () => { clearTimeout(stale); ws.close(); }, { once: true });
}

const cameraModule = () => (window as Window & { araCamera?: Camera }).araCamera;
export async function startCamera(url: string, receive: Receive, stopped: () => void, signal: AbortSignal) {
  if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera capture requires localhost or a secure browser context.');
  if (!cameraModule()) await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = () => resolve();
    script.onerror = () => { script.remove(); reject(Error('Install the optional tracker with npm run avatar:camera.')); };
    document.head.append(script);
  });
  const detect = cameraModule();
  if (!detect) throw Error('Camera module unavailable.');
  if (signal.aborted) return;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
    facingMode: 'user', frameRate: { ideal: 15, max: 24 }, width: { ideal: 480 }, height: { ideal: 360 },
  } });
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const release = () => { for (const track of stream.getTracks()) track.stop(); video.srcObject = null; };
  if (signal.aborted) { release(); return; }
  signal.addEventListener('abort', release, { once: true });
  stream.getVideoTracks()[0].onended = () => { if (!signal.aborted) stopped(); };
  video.onerror = () => { if (!signal.aborted) stopped(); };
  video.srcObject = stream;
  try {
    await video.play();
    if (!signal.aborted) await detect(video, data => {
      if (!signal.aborted) receive(data ? cameraFrame(data) : undefined);
    }, signal);
  } catch (e) { release(); throw e; }
}
