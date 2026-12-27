import { panelAt } from './panel.mjs';

// Measure a fixed band in the rest mesh. A fold must keep the same edge set
// after it rises above the band, whichever skin or player is selected.
export function hemGauge(three, g) {
  const { position: pos, uv } = g.attributes;
  const vertex = (i) => new three.Vector3().fromBufferAttribute(pos, i);
  const edges = new Map(),
    indices = new Set();
  const tri = g.index.array;
  let lower = Infinity;
  for (let k = 0; k < tri.length; k += 3)
    if (panelAt(uv.getX(tri[k]), uv.getY(tri[k])) === 82)
      for (let j = k; j < k + 3; j++) lower = Math.min(lower, pos.getY(tri[j]));
  const limit = lower + 0.117;
  for (let k = 0; k < tri.length; k += 3) {
    const i = tri[k];
    if (panelAt(uv.getX(i),uv.getY(i)) !== 82) continue;
    for (let t = 0; t < 3; t++) {
      let a = tri[k + t],
        b = tri[k + ((t + 1) % 3)];
      if (b < a) [a, b] = [b, a];
      if (Math.max(pos.getY(a), pos.getY(b)) >= limit) continue;
      const dist = vertex(a).distanceTo(vertex(b));
      if (dist <= 0.001) continue;
      edges.set(a * pos.count + b, [a, b, dist]);
      indices.add(a);
      indices.add(b);
    }
  }
  const plain = Array(pos.count),
    editor = Array(pos.count);
  const stats = (points) => {
    let peak = 0,
      delta = 0;
    for (const [a, b, d] of edges.values()) {
      peak = Math.max(peak, points[a].distanceTo(points[b]) / d);
      delta = Math.max(delta, Math.abs(points[a].y - points[b].y - (pos.getY(a) - pos.getY(b))));
    }
    return { stretch_max: +peak.toFixed(3), extra_vertical_mm: +(delta * 1000).toFixed(2) };
  };
  function compare(mesh, legs) {
    let max = 0;
    for (const i of indices) {
      plain[i] = mesh.getVertexPosition(i, plain[i] ?? new three.Vector3());
      editor[i] = legs.getVertexPosition(mesh, i, editor[i] ?? new three.Vector3());
      max = Math.max(max, plain[i].distanceTo(editor[i]));
    }
    return {
      glb: stats(plain),
      araCPU: stats(editor),
      correction_max_mm: +(max * 1000).toFixed(2),
    };
  }
  return { limit, edges, indices, compare };
}
