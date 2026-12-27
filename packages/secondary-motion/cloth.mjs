// Discrete and swept contacts between non-local features of a cloth surface.
// Every solve starts from the animated target. The previous *corrected* pose
// supplies the side of contact, not extra momentum on top of the animator.
import { Vector3, Triangle } from 'three';

function requireValue(test, message) {
  if (!test) throw Error('Cloth: ' + message);
}
const clamp = x => Math.min(1, Math.max(0, x));
const tiny = 1e-24;
const points = n => Array.from({ length: n }, () => new Vector3());

function topology({ inverseMass, triangles = [], edges = [], exclude = [], rings = 1 }) {
  const n = inverseMass?.length;
  requireValue(n > 0 && n < 1000000 && Array.from(inverseMass).every(m => Number.isFinite(m) && m >= 0),
    'expected finite nonnegative inverse masses');
  requireValue(Number.isInteger(rings) && rings >= 0 && rings <= 8, 'bad neighbourhood');
  const faces = [], lines = [], used = new Set();
  const adjacent = Array.from({ length: n }, (_, i) => new Set([i]));
  function groups(ids, size, add) {
    requireValue(ids.length % size === 0, 'incomplete index group');
    for (let i = 0; i < ids.length; i += size) {
      const idsAt = Array.from(ids.slice(i, i + size));
      requireValue(new Set(idsAt).size === size &&
        idsAt.every(id => Number.isInteger(id) && id >= 0 && id < n), 'invalid or repeated vertex index');
      add(...idsAt);
    }
  }
  function edge(a, b) {
    const key = Math.min(a, b) * n + Math.max(a, b);
    if (used.has(key)) return;
    used.add(key);
    lines.push([a, b]);
    adjacent[a].add(b);
    adjacent[b].add(a);
  }
  groups(triangles, 3, (a, b, c) => {
    faces.push([a, b, c]);
    edge(a, b);
    edge(b, c);
    edge(c, a);
  });
  groups(edges, 2, edge);
  requireValue(lines.length, 'no surface or edges');
  const ignored = adjacent.map((_, id) => {
    let local = new Set([id]);
    for (let r = 0; r < rings; r++) {
      const next = new Set(local);
      for (const a of local) for (const b of adjacent[a]) next.add(b);
      local = next;
    }
    return local;
  });
  groups(exclude, 2, (a, b) => { ignored[a].add(b); ignored[b].add(a); });
  return { n, mass: Float64Array.from(inverseMass), faces, lines, ignored };
}

// Every feature takes its lower bound from a vertex. Sort just those vertices,
// then bucket faces and edges using a fixed secondary order for equal minima.
// Sample the edge bounds after vertex/face projection has updated the surface.
function compactPhase({ n, lines, faces, ignored }, thickness) {
  const lo = new Float64Array(n * 3), hi = new Float64Array(n * 3);
  const excluded = new Uint8Array(n * n);
  for (let i = 0; i < n; i++) for (const j of ignored[i]) excluded[i * n + j] = 1;
  const first = new Int32Array(n), rank = new Int32Array(n);
  const byId = (a,b) => a[0]-b[0] || a.length-b.length || a[1]-b[1] || a[2]-b[2];
  function sweep(features, surface) {
    // Isolated points count in the surface sweep, never in the edge span.
    const vertices = [...new Set(features.flat())];
    features.sort(byId);
    const m = features.length, next = new Int32Array(m), order = new Int32Array(m);
    const left = new Float64Array(m), right = new Float64Array(m);
    const bottom = new Float64Array(m), top = new Float64Array(m);
    const back = new Float64Array(m), front = new Float64Array(m);
    const id0 = new Int32Array(m), id1 = new Int32Array(m), id2 = new Int32Array(m);
    for (let i = 0; i < m; i++) {
      id0[i] = features[i][0];
      id1[i] = features[i][1] ?? id0[i];
      id2[i] = features[i][2] ?? id1[i];
    }
    // Bitset masks for the orthogonal dimensions. Quantization is only
    // conservative pruning. Every survivor is checked at full precision.
    const stride = 24, words = (m+31) >>> 5;
    const overlaps = new Int32Array(4*stride*words);
    const types = new Int32Array(words);
    const y0 = new Int32Array(m), y1 = new Int32Array(m), z0 = new Int32Array(m), z1 = new Int32Array(m);
    const bucket = (x, d, low, scale) => Math.min(stride-1, Math.floor((x-low)*scale) || 0)*words + d*stride*words;
    return (p, prev, visit) => {
      const low = [Infinity,Infinity,Infinity], high = [-Infinity,-Infinity,-Infinity];
      for (let i = 0; i < vertices.length; i++) {
        for (let d = 0, k = 3*vertices[i]; d < 3; d++, k++) {
          const x = p[k], y = prev ? prev[k] : x;
          lo[k] = Math.min(x, y);
          hi[k] = Math.max(x, y);
          if (lo[k] < low[d]) low[d] = lo[k];
          if (hi[k] > high[d]) high[d] = hi[k];
        }
      }
      const span = low.map((v,i) => high[i] - v);
      const axis = span.indexOf(Math.max(...span)), y = (axis+1)%3, z = (axis+2)%3;
      vertices.sort((a,b) => lo[3*a+axis] - lo[3*b+axis]);
      let bin = -1, last;
      for (let i = 0; i < vertices.length; i++) {
        const v = vertices[i], key = lo[3*v+axis];
        if (key !== last) { first[++bin] = -1; last = key; }
        rank[v] = bin;
      }
      for (let i = m-1; i >= 0; i--) {
        const b = Math.min(rank[id0[i]], rank[id1[i]], rank[id2[i]]);
        next[i] = first[b];
        first[b] = i;
      }
      const dy = stride / (span[y] + thickness), dz = stride / (span[z] + thickness);
      overlaps.fill(0);
      types.fill(0);
      let l = 0;
      for (let b = 0; b <= bin; b++) for (let i = first[b]; i !== -1; i = next[i]) {
        const u = id0[i]*3, v = id1[i]*3, w = id2[i]*3;
        order[l] = i;
        left[l] = Math.min(lo[u+axis], lo[v+axis], lo[w+axis]);
        right[l] = Math.max(hi[u+axis], hi[v+axis], hi[w+axis]) + thickness;
        bottom[l] = Math.min(lo[u+y], lo[v+y], lo[w+y]);
        top[l] = Math.max(hi[u+y], hi[v+y], hi[w+y]) + thickness;
        back[l] = Math.min(lo[u+z], lo[v+z], lo[w+z]);
        front[l] = Math.max(hi[u+z], hi[v+z], hi[w+z]) + thickness;
        const word = l >>> 5, mask = 1 << l;
        // The first two tables store end bins, the last two store start bins.
        y0[l] = bucket(bottom[l], 0, low[y], dy);
        y1[l] = bucket(top[l], 2, low[y], dy);
        z0[l] = bucket(back[l], 1, low[z], dz);
        z1[l] = bucket(front[l], 3, low[z], dz);
        overlaps[y0[l] + (2*stride*words) + word] |= mask;
        overlaps[z0[l] + (2*stride*words) + word] |= mask;
        overlaps[y1[l] - (2*stride*words) + word] |= mask;
        overlaps[z1[l] - (2*stride*words) + word] |= mask;
        if (id0[i] === id1[i]) types[word] |= mask;
        ++l;
      }
      // A possible match ends at or above the query minimum and starts at
      // or below its maximum on both axes. Build suffix and prefix masks.
      for (let d = 0; d < 2; ++d) {
        const from = d * stride * words, to = from + (stride-1) * words;
        for (let k = to-1; k >= from; k--) overlaps[k] |= overlaps[k+words];
        const start = from + (2*stride+1)*words, stop = start + (stride-1)*words;
        for (let k = start; k < stop; k++) overlaps[k] |= overlaps[k-words];
      }
      for (let i = 0; i < m; i++) {
        const a = order[i], u = id0[a]*n, v = id1[a]*n, w = id2[a]*n;
        const invert = u === v ? -1 : 0;
        // Visit sorted pairs in the same order as the scalar sweep. Every
        // bit indexes one feature in the sorted array, including bit 31.
        let mask = -1 << (i+1);
        for (let k = (i+1) >>> 5; k < words && left[k*32] <= right[i]; k++) {
          let sets = overlaps[y0[i]+k] & overlaps[y1[i]+k] & overlaps[z0[i]+k] & overlaps[z1[i]+k] & mask;
          if (surface) sets &= types[k] ^ invert;
          mask = -1;
          while (sets) {
            const j = k*32 + 31 - Math.clz32(sets & -sets);
            sets &= sets-1;
            if (right[i] < left[j]) break;
            if (top[i] < bottom[j] || top[j] < bottom[i] || front[i] < back[j] || front[j] < back[i]) continue;
            const b = order[j], s = id0[b], t = id1[b];
            if (surface) {
              if (u === v) {
                if (!excluded[u+s] && !excluded[u+t] && !excluded[u+id2[b]]) visit(features[a], features[b]);
              } else if (!excluded[u+s] && !excluded[v+s] && !excluded[w+s]) visit(features[b], features[a]);
            } else if (!excluded[u+s] && !excluded[v+s] && !excluded[u+t] && !excluded[v+t])
              visit(features[a], features[b]);
          }
        }
      }
    };
  }
  const surface = faces.length && sweep([...faces,...Array.from({ length: n }, (_, i) => [i])], true);
  const edges = sweep(lines.slice(), false);
  return (p,prev,visit) => {
    if (surface) surface(p,prev,visit);
    edges(p,prev,visit);
  };
}

// Sweep and prune over the widest dimension. The bounds include both ends
// of the time step, so fast motion is not discarded by the broad phase.
function broadPhase({ n, lines, faces, ignored }, thickness) {
  const feature = ids => ({ ids, min: [0,0,0], max: [0,0,0] });
  const surface = [...faces.map(feature), ...Array.from({ length: n }, (_, i) => feature([i]))];
  const segments = lines.map(feature);
  function update(list, p, prev) {
    const span = [0,0,0], lo = [Infinity,Infinity,Infinity], hi = [-Infinity,-Infinity,-Infinity];
    for (const f of list) {
      for (let d = 0; d < 3; d++) {
        let a = Infinity, b = -Infinity;
        for (const id of f.ids) {
          const x = p[3*id+d], y = prev ? prev[3*id+d] : x;
          a = Math.min(a, x, y);
          b = Math.max(b, x, y);
        }
        f.min[d] = a;
        f.max[d] = b + thickness;
        if (a < lo[d]) lo[d] = a;
        if (b > hi[d]) hi[d] = b;
        span[d] = hi[d] - lo[d];
      }
    }
    const axis = span.indexOf(Math.max(...span));
    list.sort((a,b) => a.min[axis]-b.min[axis] || a.ids[0]-b.ids[0] ||
      a.ids.length-b.ids.length || a.ids[1]-b.ids[1] || a.ids[2]-b.ids[2]);
    return axis;
  }
  function sweep(list, p, prev, vertexFace, visit) {
    const axis = update(list, p, prev), y = (axis+1)%3, z = (axis+2)%3;
    for (let i = 0; i < list.length; ++i) {
      const a = list[i];
      candidates: for (let j = i+1; j < list.length; ++j) {
        const b = list[j];
        if (a.max[axis] < b.min[axis]) break;
        if ((vertexFace && a.ids.length === b.ids.length) ||
          a.max[y] < b.min[y] || b.max[y] < a.min[y] || a.max[z] < b.min[z] || b.max[z] < a.min[z]) continue;
        for (const k of a.ids) for (const l of b.ids) if (ignored[k].has(l)) continue candidates;
        if (a.ids.length === 3) visit(b.ids, a.ids);
        else visit(a.ids, b.ids);
      }
    }
  }
  return (p, prev, visit) => {
    if (faces.length) sweep(surface, p, prev, true, visit);
    sweep(segments, p, prev, false, visit);
  };
}

// Workspace reused across candidate pairs. The four coefficients of a
// contact are signed barycentric coordinates or segment interpolation weights.
function narrowPhase() {
  const v = points(4), vel = points(4), w = new Float64Array(4);
  const [ab, cd, diff, closest, bary, normal, end] = points(7);
  const ids = new Int32Array(4);
  const triangle = new Triangle(v[1], v[2], v[3]);
  function closestPair(isFace) {
    const [a,b,c,d] = v;
    if (isFace) {
      if (ab.subVectors(c,b).cross(cd.subVectors(d,b)).lengthSq() < tiny) return false;
      triangle.closestPointToPoint(a,closest);
      if (!Triangle.getBarycoord(closest,b,c,d,bary)) return false;
      w[0] = 1; w[1] = -bary.x; w[2] = -bary.y; w[3] = -bary.z;
      normal.subVectors(a, closest);
    } else {
      ab.subVectors(b,a);
      cd.subVectors(d,c);
      diff.subVectors(a,c);
      const aa = ab.lengthSq(), cc = cd.lengthSq(), ac = ab.dot(cd);
      const ar = ab.dot(diff), cr = cd.dot(diff), det = aa*cc-ac*ac;
      let s = det > tiny ? clamp((ac*cr-ar*cc) / det) : 0;
      let t = cc > tiny ? clamp((s*ac+cr)/cc) : 0;
      if (aa > tiny) s = clamp((t*ac-ar)/aa);
      w[0] = 1-s; w[1] = s; w[2] = t-1; w[3] = -t;
      normal.copy(diff).addScaledVector(ab, s).addScaledVector(cd, -t);
    }
    return true;
  }
  return function check(left, right, p, prev, gap, tolerance, emit) {
    ids.set(left);
    ids.set(right, left.length);
    const face = left.length === 1;
    for (let i = 0; i < 4; i++) {
      const j = 3*ids[i];
      vel[i].fromArray(p, j);
      if (prev) vel[i].sub(v[i].fromArray(prev, j));
    }
    // Conservative advancement to the first separating plane reached during
    // linear motion. Relative support speed bounds the closing speed.
    let time = prev ? 0 : 1;
    for (let step = 0; step < 14; ++step) {
      for (let i = 0; i < 4; i++) {
        if (time === 1) v[i].fromArray(p, 3*ids[i]);
        else v[i].fromArray(prev, 3*ids[i]).addScaledVector(vel[i], time);
      }
      if (!closestPair(face)) {
        if (time === 1) return;
        time = 1;
        continue;
      }
      const dist = normal.length();
      if (dist > 1e-12) normal.multiplyScalar(1/dist);
      else {
        if (face) normal.copy(ab).normalize();
        else normal.crossVectors(ab,cd).normalize();
        if (normal.lengthSq() < 0.5) {
          const axis = ab.lengthSq() > cd.lengthSq() ? ab : cd;
          normal.set(0,1,0);
          if (axis.lengthSq() > tiny) {
            axis.normalize();
            if (Math.abs(axis.y) > 0.9) normal.set(1,0,0);
            normal.addScaledVector(axis,-normal.dot(axis)).normalize();
          }
        }
      }
      if (dist <= gap + tolerance && time < 1) {
        end.set(0,0,0);
        for (let i = 0; i < 4; i++) end.addScaledVector(diff.fromArray(p,3*ids[i]),w[i]);
        const depth = gap - normal.dot(end);
        if (depth > tolerance) return emit(ids, w, normal, depth, true, face);
        time = 1;
      } else if (time === 1) {
        if (gap-dist > tolerance) emit(ids, w, normal, gap-dist, false, face);
        return;
      } else {
        let slow = Infinity, fast = -Infinity;
        for (let i = 0; i < left.length; ++i) slow = Math.min(slow, normal.dot(vel[i]));
        for (let i = left.length; i < 4; ++i) fast = Math.max(fast, normal.dot(vel[i]));
        const closing = fast-slow;
        if (closing <= 0 || (1-time)*closing < dist-gap-tolerance) return;
        time = step >= 11 ? 1 : Math.min(1, time+(dist-gap)/closing);
      }
    }
  };
}

export function createClothSolver(patch, { iterations = 16, strain = 0.12, compact = false, extraProjections = 0 } = {}) {
  const topo = topology(patch), { n, mass, lines } = topo;
  const gap = patch.thickness;
  requireValue(Number.isFinite(gap) && gap > 0, 'thickness must be positive');
  requireValue(Number.isInteger(iterations) && iterations > 0 &&
    Number.isInteger(extraProjections) && extraProjections >= 0 && iterations + extraProjections <= 128 &&
    Number.isFinite(strain) && strain >= 0 && strain <= 1, 'invalid solver settings');
  const tolerance = Math.min(1e-5, gap * 0.002);
  // The dense exclusion table is for small live proxies. Larger grids and
  // offline bakes keep the scalar sweep's linear scratch storage.
  const small = compact && n <= 1024 && topo.faces.length + lines.length <= 8192;
  const sweep = small ? compactPhase(topo, gap) : broadPhase(topo, gap);
  const check = narrowPhase();
  const u = new Vector3(), v = new Vector3();
  let previous;
  function validate(p) {
    requireValue(p?.length === 3*n && p.every(Number.isFinite), 'invalid xyz positions');
  }
  function scan(p, prior, project) {
    const stats = { count: 0, vertexFace: 0, edgeEdge: 0, blocked: 0, swept: 0, maxDepth: 0 };
    function contact(ids, w, normal, depth, swept, face) {
      ++stats.count;
      ++stats[face ? 'vertexFace' : 'edgeEdge'];
      if (swept) ++stats.swept;
      stats.maxDepth = Math.max(stats.maxDepth, depth);
      let denom = 0;
      for (let k = 0; k < 4; k++) denom += w[k]*w[k]*mass[ids[k]];
      if (denom <= 1e-12) { ++stats.blocked; return; }
      if (!project) return;
      const lambda = (depth + tolerance*0.25)/denom;
      for (let k = 0; k < 4; k++) {
        const id = ids[k], shift = lambda*w[k]*mass[id];
        if (shift) u.fromArray(p, 3*id).addScaledVector(normal, shift).toArray(p, 3*id);
      }
    }
    sweep(p, prior, (a,b) => check(a,b,p,prior,gap,tolerance,contact));
    return stats;
  }
  // Resist stretching caused by contact relative to this frame's animated
  // lengths. The last passes project contacts only, never move a pin.
  function relax(p, target) {
    for (const [a,b] of lines) {
      const sum = mass[a]+mass[b];
      if (!sum) continue;
      u.fromArray(p,3*a).sub(v.fromArray(p,3*b));
      const d = u.length();
      if (d < 1e-10) continue;
      const rest = v.fromArray(target,3*a).distanceTo(u.fromArray(target,3*b));
      u.fromArray(p,3*a).sub(v.fromArray(p,3*b));
      const k = strain*(rest-d)/(d*sum);
      v.fromArray(p,3*a).addScaledVector(u, mass[a]*k).toArray(p,3*a);
      v.fromArray(p,3*b).addScaledVector(u,-mass[b]*k).toArray(p,3*b);
    }
  }
  return {
    tolerance,
    reset() { previous = undefined; },
    measure(xyz) { validate(xyz); return scan(xyz, undefined, false); },
    solve(target) {
      validate(target);
      const p = Float64Array.from(target);
      const before = scan(p, undefined, false);
      let passes = 0, swept = 0, projected = false;
      if (previous || before.count) {
        // Increase the ceiling for tight folds without prolonging strain
        // relaxation. A separated surface still exits on its first clear pass.
        for (let k = 0; k < iterations + extraProjections; k++) {
          const stats = scan(p, k === 0 ? previous : undefined, true);
          swept += stats.swept;
          passes++;
          if (stats.count === stats.blocked) break;
          projected = true;
          if (strain && k < Math.floor(iterations/3)) relax(p, target);
        }
      }
      validate(p);
      const after = projected ? scan(p, undefined, false) : { ...before };
      let correction = 0;
      for (let i = 0; i < n; i++) {
        correction = Math.max(correction, u.fromArray(p,i*3).distanceTo(v.fromArray(target,i*3)));
      }
      previous = p.slice();
      return { positions: p, before, after, correction, swept, passes };
    },
  };
}
