/** Pure editor and input checks. No camera, network or DOM is used. */
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { Euler, Matrix4 } from 'three';
import { fresh, lengths, readRecipe, strengths, tints } from '../src/app/avatar/recipe';
import { cameraFrame, connectLocal, parseFrame, startCamera, type FaceFrame, type FaceResult } from '../src/app/avatar/tracking';

const original = fresh();
const extrema = fresh();
for (const key of strengths) extrema.motion[key] = 1;
for (const [n, key] of lengths.entries()) extrema.style[key] = n % 2 ? -1 : 1;
for (const key of tints) extrema.style[key] = '#Fa03aA';
extrema.style.accessories = false;
assert.deepEqual(readRecipe(JSON.parse(JSON.stringify(extrema))), extrema);
assert.deepEqual(readRecipe(fresh()), original);
const regions = [
  { role: 'hood', material: 'Hoodie', uv: [0, 0, .5, .5] },
  { role: 'cord', material: 'Hoodie', bounds: [-.15, -.2, .08, .15, .25, .29] },
];
const fitted = { ...original, profile: { regions } };
assert.deepEqual(readRecipe(JSON.parse(JSON.stringify(fitted))), fitted);
for (const invalid of [[], [...regions, { role: 'unrecognized', material: 'Hoodie' }],
  [{ role: 'hood', material: 'Hoodie', uv: [1, 0, .5, .5] }], Array(33).fill(regions[0])]) {
  assert.throws(() => readRecipe({ ...original, profile: { regions: invalid } }), /Avatar motion/);
}
const copy = readRecipe(extrema);
copy.motion.hair = 0;
copy.style.fringe = 0;
assert.equal(extrema.motion.hair, 1);
assert.equal(extrema.style.fringe, 1);

const hostile = JSON.parse('{"__proto__":{"surprise":1},"constructor":3,"tracker":"not-a-port","url":"anything","author":"x","mesh":[],"motionPort":2}');
assert.deepEqual(readRecipe({ ...hostile, ...original, style: { ...hostile, eyeColor: '' }, motion: { ...original.motion, ...hostile } }), original);
for (const bad of [null, 3, [], {}, { ...original, version: 2 }, { ...original, style: [] }, { ...original, motion: {} },
  { ...original, style: { accessories: 0 } }, { ...original, motion: { ...original.motion, drag: '1' } }])
  assert.throws(() => readRecipe(bad), /Invalid Avatar Lab/);
for (const key of strengths)
  for (const value of [NaN, Infinity, -Infinity, -0.01, 1.01])
    assert.throws(() => readRecipe({ ...original, motion: { ...original.motion, [key]: value } }));
for (const key of lengths)
  for (const value of [NaN, Infinity, -Infinity, -1.01, 1.01])
    assert.throws(() => readRecipe({ ...original, style: { [key]: value } }));
for (const key of tints)
  for (const value of ['#fff', 'AA99CC', '#00000000', '#123xyz', 1, false])
    assert.throws(() => readRecipe({ ...original, style: { [key]: value } }));
console.log('OK recipe round trip, limits, independent defaults and allowed fields');

for (const text of ['x', '{}', 'null', '[]', '{"yaw":"3"}', '{"roll":1e999}', '{"weights":{"aa":1e999}}',
  '{"weights":{"__proto__":1,"constructor":0,"unknown":1}}', '{"yaw":0}'.padEnd(4097)])
  assert.equal(parseFrame(text), undefined, text.slice(0, 60));
assert.equal(parseFrame('{"yaw":0}'.padEnd(4096))?.yaw, 0);
assert.deepEqual(parseFrame('{"pitch":-8,"yaw":9,"roll":-5,"weights":{"blinkLeft":3,"aa":-2,"eyeWideRight":0.45,"constructor":1}}'),
  { pitch: -.85, yaw: 1.4, roll: -.8, weights: { blinkLeft: 1, aa: 0, eyeWideRight: .45 } });
const matrix = new Matrix4().makeRotationFromEuler(new Euler(.12, -.23, .34, 'YXZ')).toArray();
const frame = cameraFrame({
  matrix, scores: {
    eyeBlinkLeft: .4, eyeBlinkRight: 2, jawOpen: 1, mouthFunnel: .42, mouthSmileLeft: .1, mouthSmileRight: .7,
    mouthPucker: NaN, eyeWideLeft: Infinity, browInnerUp: -.3,
  },
});
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);
near(frame.pitch, .12);
near(frame.yaw, .23);
near(frame.roll, -.34);
near(frame.weights.aa, .58);
near(frame.weights.oh, .42);
near(frame.weights.mouthSmile, .4);
near(frame.weights.blinkLeft, .5);
near(frame.weights.blinkRight, 1);
assert.ok(Object.values(frame.weights).every(v => Number.isFinite(v) && v >= 0 && v <= 1));
for (const matrix of [undefined, [1], Array(16).fill(NaN), Array(16).fill(Infinity)]) {
  const neutral = cameraFrame({ scores: {}, matrix });
  assert.ok(!neutral.pitch && !neutral.yaw && !neutral.roll && Object.values(neutral.weights).every(x => x === 0));
}
console.log('OK local tracker frames, size and channel limits, camera rotation, blinks and mouth mapping');

const restore: (() => void)[] = [];
function mock(key: string, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, value });
  restore.push(() => previous ? Object.defineProperty(globalThis, key, previous) : Reflect.deleteProperty(globalThis, key));
}
const sockets: TestSocket[] = [];
class TestSocket {
  onmessage?: (message: { data: unknown }) => void;
  onclose?: () => void;
  closes = 0;
  constructor(readonly url: string) { sockets.push(this); }
  close() { if (++this.closes === 1) this.onclose?.(); }
  send(data: unknown) { this.onmessage?.({ data }); }
}

try {
  mock('WebSocket', TestSocket);
  const frames: (FaceFrame | undefined)[] = [];
  const receive = (f?: FaceFrame) => { frames.push(f); };
  let disconnected = 0;
  const closed = () => { disconnected++; };
  const live = new AbortController();
  for (const port of [0, -1, 65536, .5, Infinity, NaN]) assert.throws(() => connectLocal(port, receive, closed, live.signal));
  connectLocal(65535, receive, closed, AbortSignal.abort());
  assert.equal(sockets.length, 0);
  connectLocal(4567, receive, closed, live.signal);
  const socket = sockets[0];
  assert.equal(socket.url, 'ws://127.0.0.1:4567');
  socket.send(new Uint8Array([123, 125]));
  socket.send('broken');
  assert.equal(frames.length, 0);
  socket.send('{"weights":{"happy":0.4}}');
  assert.equal(frames[0]?.weights.happy, .4);
  const cancel = new AbortController();
  let received = 0;
  connectLocal(1, () => { received++; cancel.abort(); }, closed, cancel.signal);
  sockets[1].send('{"pitch":0.2}');
  assert.equal(sockets[1].closes, 1);
  const remote = new AbortController();
  connectLocal(65535, receive, closed, remote.signal);
  sockets[2].send('{"yaw":0.6}');
  sockets[2].close();
  assert.equal(disconnected, 1);
  await delay(680);
  assert.equal(received, 1);
  assert.equal(frames.length, 3);
  assert.equal(frames[2], undefined);
  live.abort();
  socket.send('{"yaw":0.5}');
  assert.equal(socket.closes, 1);
  assert.equal(disconnected, 1);
  assert.equal(frames.length, 3);
  console.log('OK loopback port limits, invalid input, stale frames, remote close and local abort');

  // Simulate permission resolution both before and after closing the editor.
  let result: ((r: FaceResult | null) => void) | undefined;
  let requested = 0, stopped = 0;
  const track = { stop: () => { stopped++; } };
  const video = { srcObject: null, play: async () => {} };
  mock('navigator', { mediaDevices: { getUserMedia: async ({ audio }: { audio: boolean }) => {
    requested++;
    assert.equal(audio, false);
    return { getTracks: () => [track], getVideoTracks: () => [track] };
  } } });
  mock('document', { createElement: (tag: string) => { assert.equal(tag, 'video'); return video; } });
  mock('window', { araCamera: async (_video: unknown, callback: typeof result) => { result = callback; } });
  const pending = new AbortController();
  const capture = startCamera('', receive, closed, pending.signal);
  pending.abort();
  await capture;
  assert.equal(stopped, 1);
  assert.equal(video.srcObject, null);
  const running = new AbortController();
  await startCamera('', receive, closed, running.signal);
  assert.equal(requested, 2);
  assert.ok(result);
  result({ scores: { mouthPucker: .68 } });
  assert.equal(frames.at(-1)?.weights.ou, .68);
  running.abort();
  result(null);
  assert.equal(frames.at(-1)?.weights.ou, .68);
  assert.equal(stopped, 2);
  assert.equal(video.srcObject, null);
  console.log('OK simulated camera capture, no microphone, late permission and release');
} finally {
  for (const undo of restore.reverse()) undo();
}
