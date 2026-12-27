/** Camelia v2. UV origin is the upper left. The lower left block wraps all 22 pleats. */
export function panelAt(u, v) {
  const x = Math.floor(16 * u), y = Math.floor(16 * v);
  return y >= 12 && x < 8 ? 82 : x + 16 * y;
}
