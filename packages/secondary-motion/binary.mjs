// Preserve the original binary payload and all unrelated glTF fields. Work
// only with one embedded buffer. Never fetch external resources.
import { compileProfile } from './profile.mjs';

const jsonType = 0x4e4f534a, binType = 0x004e4942;
const pad = n => Math.ceil(n / 4) * 4;

export function readGLB(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = n => view.getUint32(n, true);
  if (bytes.length < 28 || u32(0) !== 0x46546c67 || u32(4) !== 2 || u32(8) !== bytes.length ||
      u32(16) !== jsonType || u32(12) % 4) throw Error('Invalid GLB 2 header');
  const bin = 20 + u32(12);
  if (bin + 8 > bytes.length || u32(bin + 4) !== binType || u32(bin) % 4 || bin + 8 + u32(bin) !== bytes.length)
    throw Error('Expected one embedded GLB binary chunk');
  const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, bin)));
  const buffer = doc.buffers?.[0];
  if (doc.asset?.version !== '2.0' || doc.buffers?.length !== 1 || buffer.uri !== undefined ||
      !Number.isInteger(buffer.byteLength) || buffer.byteLength < 1 || pad(buffer.byteLength) !== u32(bin))
    throw Error('Expected one embedded glTF 2 buffer');
  return { doc, data: bytes.subarray(bin + 8) };
}

export function writeGLB(doc, data, extra = []) {
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const bin = 20 + pad(json.length), length = extra.reduce((n, b) => n + b.byteLength, data.byteLength);
  const bytes = new Uint8Array(bin + 8 + pad(length)), view = new DataView(bytes.buffer);
  const word = (i, n) => view.setUint32(i, n, true);
  word(0, 0x46546c67);
  word(4, 2);
  word(8, bytes.length);
  word(12, bin - 20);
  word(16, jsonType);
  bytes.set(json, 20);
  bytes.fill(32, 20 + json.length, bin);
  word(bin, pad(length));
  word(bin + 4, binType);
  let start = bin + 8;
  for (const block of [data, ...extra]) {
    bytes.set(block, start);
    start += block.byteLength;
  }
  return bytes;
}

export function withSprings(input, profile, { replace = false } = {}) {
  const { doc, data } = readGLB(input);
  if (doc.extensions?.VRMC_vrm?.specVersion !== '1.0') throw Error('Expected an existing VRM 1.0 avatar');
  const key = 'VRMC_springBone';
  if (doc.extensions[key] && !replace) throw Error('Avatar already has springs. Use replace only for a full profile.');
  const spring = compileProfile(doc, profile);
  const ids = new Set(spring.springs.flatMap(s => s.joints.map(j => j.node)));
  for (const clip of doc.animations ?? []) {
    if (clip.channels.some(({ target }) => ids.has(target.node))) throw Error('Animated spring joint in VRM');
  }
  doc.extensions[key] = spring;
  doc.extensionsUsed = [...new Set([...(doc.extensionsUsed ?? []), key])];
  return writeGLB(doc, data);
}
