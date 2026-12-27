import { clamp, lerp, pchip, smoothstep, type Vec3 } from '../../math';
import { browUV, irisUV, skinUV, swatch } from './paint';
import type { Surface, UV } from './surface';
import { animeSliders } from './options';

/** Stations through the skull from crown to chin. Width, cheek plane, front and back in profile. */
const sections = [
  [32, 1, 5, 7, 3],
  [48, 65, 0, 87, -83],
  [80, 100, 0, 132, -122],
  [137, 127, 0, 161, -154],
  [195, 134, 3, 170, -160],
  [227, 131, 5, 168, -159],
  [260, 126, 9, 156, -146],
  [287, 120, 17, 159, -140],
  [310, 114, 25, 163, -127],
  [331, 107, 34, 167, -105],
  [348, 99, 44, 166, -70],
  [355, 95, 47, 170, -47],
  [360, 91, 50, 167, -29],
  [367, 86, 54, 168, -9],
  [380, 73, 61, 160, 6],
  [394, 52, 76, 155, 33],
  [411, 24, 109, 151, 80],
  [421, 7, 130, 145, 117],
  [422, 1, 135, 137, 133],
];
const basis = sections.map((r) => r[0]);
const [width, side, forehead, back] = [1, 2, 3, 4].map((i) =>
  pchip(
    basis,
    sections.map((r) => r[i])
  )
);
const ridge = pchip([208, 245, 267, 282, 296, 305, 308, 315, 325, 337, 349], [0, 1, 5, 10, 20, 30, 30, 25, 13, 1, 0]);
const gauss = (t: number) => Math.exp(-t * t);
const { cos, sin, PI, abs } = Math;

/** Shape the skull, skin and drawn details in the same space. Taper changes to zero at the hairline and neck. */
export function faceShape(modifiers: Record<string, number>, soft = false) {
  const value = (key: keyof typeof animeSliders) => clamp(modifiers[key] ?? 0, -1, 1);
  if (!soft && !Object.keys(animeSliders).some((key) => modifiers[key])) return undefined;
  const size = value('eyes/eye-scale'),
    height = value('eyes/eye-height2'),
    spacing = value('eyes/eye-trans');
  const outer = value('eyes/eye-corner1'),
    inner = value('eyes/eye-corner2');
  const depth = value('nose/nose-scale-depth');
  const lips = value('mouth/mouth-scale-horiz'),
    smile = value('mouth/mouth-angles');
  const chin = value('chin/chin-width'),
    length = value('chin/chin-height');

  return ([x, y, z]: Vec3): Vec3 => {
    const a = abs(x),
      forward = smoothstep(37, 92, z);
    const eye = forward * smoothstep(6, 26, a) * (1 - smoothstep(98, 127, a)) * smoothstep(170, 220, y) * (1 - smoothstep(282, 323, y));
    const mouth = forward * (1 - smoothstep(34, 71, a)) * smoothstep(319, 350, y) * (1 - smoothstep(380, 411, y));
    const jaw = smoothstep(318, 411, y);
    const u = smoothstep(29, 102, a);
    const dx = eye * Math.sign(x) * (7.5 * spacing + 0.19 * size * (a - 65));
    const dy = eye * ((y - 265) * (0.15 * size + 0.2 * height) - 12 * lerp(inner, outer, u));
    const tip = gauss(x / 17) * gauss((y - 305) / 23) * forward;
    // Let the smile wrap around the cheeks in profile without detaching the ink from the lips.
    const lipCurve = soft ? 22.5 * smoothstep(5, 32, a) * mouth * gauss((y - 359) / 20) : 0;
    // A shallower orbital plane keeps the far eye visible at three-quarter angles.
    const socket = soft ? 31 * smoothstep(31, 111, a) * smoothstep(15, 73, z) * gauss((y - 260) / 70) : 0;
    // Keep the iris round in profile. The inner corner recedes and the arc
    // turns more quickly towards the temple above the cheek.
    const orbit = soft ? forward * (
      4.0 * gauss((a - 52) / 18) * gauss((y - 261) / 16)
      - 5.2 * gauss((a - 77) / 19) * gauss((y - 246) / 17)
      - 4.8 * gauss((a - 33) / 13) * gauss((y - 266) / 13)
      - 4.7 * gauss((a - 62) / 19) * gauss((y - 283) / 12)
    ) : 0;
    const jawTip = soft ? 3.9 * gauss((y - 408) / 22) * gauss(x / 39) * forward : 0;
    return [
      x + dx + x * (0.32 * lips * mouth + 0.26 * jaw * chin),
      y + dy - 7 * (smile + (soft ? 0.19 : 0)) * mouth * smoothstep(0, 32, a) + 16 * length * jaw,
      z + 11 * depth * tip + socket - lipCurve + (soft ? 0.6 * tip : 0) + orbit + jawTip,
    ];
  };
}

function front(x: number, y: number) {
  const d = side(y),
    a = x / width(y);
  const round = Math.max(0, 1 - a * a) ** 0.56;
  const nose = ridge(y) * gauss(x / (11 + 5 * gauss((y - 310) / 14)));
  const socket = 13 * gauss((abs(x) - 65) / 39) * gauss((y - 262) / 24);
  return d + (forehead(y) - d) * round + nose - socket;
}

const jaw: Record<string, number> = {
  jawOpen: 1,
  viseme_FF: 0.12,
  viseme_TH: 0.24,
  viseme_DD: 0.25,
  viseme_kk: 0.36,
  viseme_CH: 0.18,
  viseme_SS: 0.1,
  viseme_nn: 0.19,
  viseme_RR: 0.28,
  viseme_aa: 0.92,
  viseme_E: 0.44,
  viseme_I: 0.22,
  viseme_O: 0.72,
  viseme_U: 0.36,
};

// The ink along the jaw must follow the same speech shapes as the skin.
function jawDrop(y: number) {
  const moves: Record<string, Vec3> = {};
  const drop = 12 * smoothstep(358, 412, y);
  if (drop) for (const [name, weight] of Object.entries(jaw)) moves[name] = [0, drop * weight, -drop * weight * 0.23];
  return moves;
}

function skull(s: Surface, low: boolean, exposed: boolean, soft: boolean) {
  const sample = (u: number, v: number, face?: boolean) => {
    const a = (u - 0.5) * PI * 2,
      y = 32 + 390 * (1 - (1 - v) ** 1.44),
      x = sin(a) * width(y);
    const z = cos(a) >= 0 ? front(x, y) : side(y) + (side(y) - back(y)) * cos(a);
    const uv = (face ?? cos(a) > 0) ? skinUV(x, y) : swatch('skin', 0.54 + 0.14 * cos(a));
    const moves = jawDrop(y);
    const sneer = 5 * gauss((y - 326) / 20) * gauss((abs(x) - 22) / 14);
    if (sneer > 0.01 && z > 98) moves[x > 0 ? 'noseSneerLeft' : 'noseSneerRight'] = [0, -sneer, sneer * 0.18];
    return { p: [x, y, z] as Vec3, uv, moves };
  };
  const w = low ? 56 : 108, h = low ? 42 : 78;
  if (exposed) {
    // Split the two patches at the temple so UV interpolation never crosses the eye atlas.
    s.grid(w / 2, h, (u, v) => sample(0.25 + u / 2, v, true));
    s.grid(w / 2, h, (u, v) => sample(0.75 + u / 2, v, false));
  } else s.grid(w, h, sample);

  // A tapered line along the jaw keeps the chin distinct from the neck.
  const jawY = (t: number) => 318 + 104 * (soft ? 1 - (1 - t) ** 1.38 : t);
  for (const d of [-1, 1])
    s.stroke(
      25,
      (t) => {
        const y = jawY(t),
          k = 1 - 0.012 * (1 - t) ** 1.5 - (soft ? smoothstep(0.956, 1, t) : 0),
          x = width(y) * k;
        return [d * x, y, front(x, y) + 0.7 + (soft ? 4.1 * smoothstep(0.92, 1, t) : 0)];
      },
      (t) => 0.2 + 1.42 * smoothstep(0, 0.42, t) - (soft ? 0.85 * smoothstep(0.966, 1, t) : 0),
      swatch('rose', 0.06),
      5,
      (t) => jawDrop(jawY(t))
    );

  // Two short strokes follow the actual raised bridge. Both disappear into the skin at their ends.
  for (const sign of [-1, 1])
    s.grid(soft ? 2 : 4, soft ? 8 : 10, (u, v) => {
      const y = (sign < 0 ? 313 : 296) + 17 * v,
        x = sign * (1 + u * (sign < 0 ? 1.9 : 5.2) * sin(PI * v));
      return { p: [x, y, front(x, y) + 0.85], uv: sign < 0 ? swatch('rose', 0.05 + 0.3 * v) : swatch('pearl', 0.88) };
    });

  if (soft) {
    // Spend the saved bridge samples on a slim ridge. It is edge-on from
    // the front and follows the same nose sculpt as the skin in profile.
    s.grid(2, 24, (u, v) => {
      const y = 278 + 76 * v;
      const taper = smoothstep(0, 0.18, v) * smoothstep(1, 0.68, v);
      return {
        p: [0, y, front(0, y) - 1.7 + (0.02 + 3.42 * taper) * u],
        uv: swatch('rose', 0.03 + 0.12 * (1 - u)),
      };
    });
  }
  for (const d of [-1, 1]) {
    if (exposed) {
      // Model the rim and hollow in the same surface. Its opening faces diagonally outwards.
      s.grid(low ? 20 : 32, low ? 14 : 22, (u, v) => {
        const a = 2 * PI * u, b = PI * (0.001 + 0.998 * v);
        const x = sin(a) * sin(b), y = -cos(b), z = cos(a) * sin(b);
        const r = Math.hypot((x + 0.13) / 0.68, (y + 0.1) / 0.78);
        const hollow = z > 0 ? 1 - smoothstep(0.66, 1, r) : 0;
        const w = 23 * x - y * 6, depth = 19 * z - 6 * hollow;
        const light = 0.62 + 0.14 * z - 0.41 * hollow - 0.12 * x - 0.28 * gauss((r - 0.74) / 0.1);
        return { p: [d * (124 + w * 0.72 + depth * 0.69), 293 + 41 * y, 23 - w * 0.69 + depth * 0.72], uv: swatch('skin', light) };
      }, d < 0);
      s.stroke(15, (t) => [d * (128 + 12 * sin(PI * t)), 273 + 37 * t, 41 - 11 * sin(PI * t)], (t) => 2.9 * sin(PI * t), swatch('skin', 0.63));
      continue;
    }
    s.bead([d * 121, 293, 17], [22, 42, 25], (x, y, z) => swatch('skin', 0.6 + 0.2 * z + 0.12 * y + 0.12 * x * d), 20);
    s.bead([d * 129, 291, 22], [17, 30, 21], (x, y, z) => swatch('skin', 0.24 + 0.2 * y - 0.1 * z + 0.11 * x * d), 16);
    s.stroke(
      20,
      (t) => [d * (126 + 13 * sin(PI * t)), 268 + 47 * t, 36 - 9 * sin(t * PI)],
      (t) => 0.3 + 3.1 * sin(PI * t),
      swatch('skin', 0.76)
    );
    s.stroke(
      18,
      (t) => [d * (123 + 19 * sin(PI * t)), 255 + 74 * t, 33 - 10 * sin(PI * t)],
      (t) => 0.18 + 0.97 * sin(PI * t),
      swatch('rose', 0.09)
    );
  }
}

/** One curved aperture for the whites and iris. The two rims and all lashes share its closure curve. */
function eye(s: Surface, sign: number, low: boolean, soft: boolean) {
  const side = sign > 0 ? 'Left' : 'Right';
  const open = (u: number) => Math.max(0.01, sin(PI * u)) ** 0.72;
  const xAt = (u: number) => (soft ? 30 + 76 * u : 29 + 73 * u);
  const base = (u: number) => (soft ? 269 - u * 9 : 270 - u * 15);
  const upper = (u: number) => base(u) - (soft ? 19 : 16.4) * open(u);
  const lower = (u: number) => base(u) + (soft ? 21.6 : 22.4) * open(u);
  const columns = low ? 16 : 32;
  const point = (u: number, v: number, dx: number, dy: number, offset: number, uv: UV, closedShift = dy) => {
    const x = sign * (xAt(u) + dx),
      y = lerp(upper(u), lower(u), v) + dy;
    const closed = base(u) + 9 * open(u) + closedShift;
    const z = front(x, y) + offset + 3.3 * open(u) * Math.max(0, 4 * v * (1 - v));
    const deflect = (dy: number): Vec3 => [0, dy, front(x, y + dy) + offset - z];
    return {
      p: [x, y, z] as Vec3,
      uv,
      moves: {
        ['eyeBlink' + side]: deflect(closed - y),
        ['eyeWide' + side]: deflect(open(u) * lerp(-6.2, 4.5, v)),
        ['eyeSquint' + side]: deflect((closed - y) * 0.46),
      },
    };
  };
  s.grid(
    columns,
    low ? 5 : 10,
    (u, v) => {
      const x = sign * (xAt(u) - (soft ? 65 : 62.5)),
        y = lerp(upper(u), lower(u), v);
      return point(u, v, 0, 0, 1.85, irisUV(x, y));
    },
    sign < 0
  );
  s.grid(columns, 2, (u, v) =>
    point(u, 0, 0, lerp(-1, 1, v) * (1 + (soft ? 4.9 : 5) * open(u) * (0.55 + u)), 3.6, swatch('line', 0.05 + 0.2 * v + 0.3 * Math.abs(2 * u - 1)))
  );
  s.grid(columns, 1, (u, v) => point(u, 1, 0, (v - 0.5) * (1 + (soft ? 4.1 : 2.4) * u ** 3), 2.8, swatch('rose', 0.63 * (1 - u))));
  s.grid(columns, 1, (u, v) => point(u, 0, 0, -14 * open(u) - (v - 0.5) * 1.45 * open(u), 1.9, swatch('rose', 0.37 + 0.3 * u)));
  // The wing joins the upper rim, fans out, then flicks up at the temple.
  // Its base tracks the blink while the outer tip stays on the cheekbone.
  if (soft) s.grid(7, 1, (t, v) => {
    const x = 86 + 37 * t;
    const u = Math.min(1, (x - 30) / 76);
    const top = 242 + 3.7 * sin(PI * t) + 1.7 * t;
    const bottom = 253 + 11.2 * sin(PI * t) - 9.3 * t;
    const closed = (v - 0.5) * 10 * (1 - t) - 12 * smoothstep(0.28, 1, t);
    return point(u, 0, x - xAt(u), lerp(top, bottom, v) - upper(u), 5 + 12 * t, swatch('line', 0.07 + 0.26 * v), closed);
  });
  const lashes = soft ? [
    [0.81, 16, 11.2, 5.3, 4],
    [0.701, 12, 10.6, 3.1, 4],
    [0.595, 10, 13.4, 4.4, 5],
    [0.445, 5.1, 12.4, 3.9, 4],
    [0.315, 3.4, 8.8, 2.5, 4],
  ] : [
    [0.85, 23, 10, 8.4],
    [0.73, 12, 14, 4.5],
    [0.53, 8, 13, 3.2],
    [0.39, 4, 10, 2.2],
  ];
  for (const [root, run, lift, width, segments = 7] of lashes) {
    s.grid(segments, 1, (t, v) => {
      const y = (v - 0.5) * width * (soft ? 1 - t ** 1.5 : 1 - t) - 3 - lift * t * t;
      // Curve up and out to keep a tapered silhouette beside the nose in profile.
      return point(root, 0, t * run, y, 5.5 + t * (soft ? 7 + root * 8 : 2.9), swatch('line', 0.1 + 0.37 * t));
    });
  }
  for (const u of [0.74, 0.85, 0.93])
    s.grid(3, 1, (t, v) => point(u, 1, t * (soft ? 6 : 4), (v - 0.5) * (1 - t) * (soft ? 2.1 : 1.6) + 3.3 * t, 3.4, swatch('rose', 0.2)));
  s.grid(22, 2, (u, v) => {
    const x = sign * (24 + 78 * u),
      y = 230 - 10 * sin(PI * u * 0.76) - 1.5 * u + (v - 0.5) * (2.3 + 5 * open(u)) * (1 - u ** 4);
    const lift = (h: number): Vec3 => [0, h, front(x, y + h) - front(x, y)];
    return {
      p: [x, y, front(x, y) + 2.2],
      uv: soft ? browUV(u, v) : swatch('violet', 0.39 + 0.28 * v),
      moves: {
        ['browDown' + side]: lift(13 * (1 - u)),
        ['browOuterUp' + side]: lift(-15 * u),
        browInnerUp: lift(-13 * (1 - u)),
      },
    };
  });
}

const spread: Record<string, number> = {
  mouthSmile: 1.27,
  mouthFrown: 0.94,
  mouthPucker: 0.56,
  mouthPress: 0.81,
  mouthStretch: 1.39,
  mouthUpperUp: 1.07,
  viseme_PP: 0.8,
  viseme_FF: 1.15,
  viseme_CH: 0.7,
  viseme_SS: 1.21,
  viseme_RR: 0.7,
  viseme_aa: 1.07,
  viseme_E: 1.32,
  viseme_I: 1.35,
  viseme_O: 0.68,
  viseme_U: 0.46,
};
function mouth(s: Surface, soft: boolean) {
  const shapes = new Set([...Object.keys(spread), ...Object.keys(jaw)]);
  const at = (u: number, v: number, name: string): Vec3 => {
    const t = 2 * u - 1,
      mid = Math.max(0.001, 1 - t * t),
      gap = jaw[name] ?? 0;
    const x = t * 29.4 * (spread[name] ?? 1);
    const smile = name === 'mouthSmile' ? 12 : name === 'mouthFrown' ? -8 : name === 'mouthPucker' ? 0 : 3.5;
    // A fine line through the middle with a short, dark accent at each corner.
    // Keep the speech aperture tapered to zero at either end in every expression.
    const line = soft ? (2.5 + 1.15 * gauss((abs(t) - 0.9) / 0.09)) * (1 - abs(t) ** 24) / mid ** 0.6 : 3.05;
    const y =
      359.5 - smile * t * t + ((v - 0.5) * line + gap * (v * 30 - 4.5) - (name === 'mouthUpperUp' ? (1 - v) * 7 : 0)) * mid ** 0.6;
    return [x, y, front(x, Math.max(350, y - gap * 12)) + 2.2 + gap * 3];
  };
  s.grid(24, 6, (u, v) => {
    const p = at(u, v, ''),
      moves: Record<string, Vec3> = {};
    for (const name of shapes) {
      const q = at(u, v, name);
      moves[name] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    }
    const ink = soft ? 0.22 + 0.56 * v ** 2 + 0.42 * gauss((u - 0.5) / 0.24) : 0.09 + 0.62 * v ** 2;
    return { p, uv: swatch('inside', ink), moves };
  });
  s.grid(10, 1, (u, v) => {
    const x = -5 + 12 * u,
      y = 364 + 1.75 * v * sin(PI * u);
    const moves: Record<string, Vec3> = {};
    for (const [name, openness] of Object.entries(jaw)) moves[name] = [0, 26 * openness, -3 * openness];
    return { p: [x, y, front(x, y) + 1.4], uv: swatch('pearl', 0.95), moves };
  });
}

export function drawFace(s: Surface, low: boolean, soft = false, exposed = false) {
  skull(s, low, exposed || soft, soft);
  for (const side of [-1, 1]) eye(s, side, low, soft);
  mouth(s, soft);
}
