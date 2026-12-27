/** Repaint the atlas layout in looks/anime/paint.ts, also used by the Lantern example. */
import { unzlibSync } from 'fflate';
import { encodePNG } from '../core/garments/textures';
import { clamp, lerp, smoothstep, type Vec3 } from '../core/math';

export type Palette = { hair?: Vec3; iris?: Vec3; jewel?: Vec3 };

/** Ara's own RGB PNG writer always emits one IDAT and unfiltered scanlines. Do not
 * decode arbitrary images. Keep the decompressor bounded even with a malformed pack. */
function pixels(bytes: Uint8Array) {
  if (bytes.length < 57) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(16) !== 1024 || view.getUint32(20) !== 1024 ||
      view.getUint16(24) !== 0x0802 || bytes[28] || view.getUint32(37) !== 0x49444154 ||
      view.getUint32(33) !== bytes.length - 57) return;
  const size = 1024 * 3073;
  const raw = unzlibSync(bytes.subarray(41, -16), { out: new Uint8Array(size + 1) });
  if (raw.length !== size) return;
  const data = new Uint8Array(1024 * 1024 * 4);
  for (let y = 0, k = 0; y < 1024; y++) {
    let i = y * 3073;
    if (raw[i++] !== 0) return;
    for (let x = 0; x < 1024; x++) {
      data[k++] = raw[i++];
      data[k++] = raw[i++];
      data[k++] = raw[i++];
      data[k++] = 255;
    }
  }
  return data;
}

/** Place the chosen tone at the midtone of the source. The linear ramps below
 * and above it retain painted ink lines, sparkles, and individual highlights. */
export function paintAtlas(png: Uint8Array, colors: Palette): Uint8Array | undefined {
  const rgba = pixels(png);
  if (!rgba) return;
  const light = (i: number) => 0.27 * rgba[i] + 0.56 * rgba[i + 1] + 0.17 * rgba[i + 2];
  const dye = (i: number, color: Vec3, mid: number, amount = 1) => {
    const l = light(i);
    for (let c = 0; c < 3; c++) {
      const base = 9 + color[c] * 0.92;
      const value = l < mid ? lerp([9, 7, 19][c], base, l / mid) : lerp(base, 255, (l - mid) / (255 - mid));
      rgba[i + c] = Math.round(lerp(rgba[i + c], value, amount));
    }
  };
  if (colors.hair) {
    // The source may be very dark or pale. Sample the broad lit strip, avoiding its highlight band.
    let lightSum = 0;
    for (let y = 240; y < 400; y += 4)
      for (let x = 640; x < 896; x += 4) lightSum += light(4 * (y * 1024 + x));
    const mid = clamp(lightSum / (40 * 64), 42, 218);
    for (let y = 0; y < 832; y++)
      for (let x = 512; x < 1024; x++) dye(4 * (y * 1024 + x), colors.hair, mid);
    // The bob also samples the root and silver ramps.
    for (let y = 928; y < 1024; y++)
      for (let x = 256; x < 512; x++) dye(4 * (y * 1024 + x), colors.hair, 164);
  }
  if (colors.iris) {
    for (let y = 581; y <= 759; y++)
      for (let x = 178; x <= 334; x++) {
        const i = 4 * (y * 1024 + x);
        const r = Math.hypot((x - 256) / (4.35 * 17.7), (y - 670) / (4.45 * 19));
        const amount = smoothstep(1, 0.9, r) * smoothstep(24, 53, light(i));
        if (amount) dye(i, colors.iris, 131, amount);
      }
  }
  if (colors.jewel) {
    for (let y = 832; y < 928; y++)
      for (let x = 512; x < 1024; x++) dye(4 * (y * 1024 + x), colors.jewel, 145);
  }
  return encodePNG(1024, 1024, rgba, false, 1);
}
