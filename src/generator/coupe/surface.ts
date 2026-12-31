import { type Car, lerp, p, profile, smoothstep, steps } from './geometry';
import { axle } from './wheels';

export const tail = -2.195, nose = 2.28;
export const rearDeck = -1.585, latch = -.7, hinge = .71;
export const glassEdge = .8;
export const sill = .15;
export const arch = .386;
export const archEnds = arch + .023;

const width = profile([
  [tail, .879], [-1.96, .953], [-1.4, .998], [-1.15, .994], [-.46, .925], [.21, .914],
  [.79, .946], [1.31, .971], [1.72, .953], [2.08, .924], [nose, .86],
]);
const crest = profile([
  [tail, .818], [-2.08, .865], [-1.5, .916], [-1.21, .91], [-.6, .854], [.4, .787],
  [1.03, .821], [1.29, .838], [1.52, .824], [1.85, .763], [2.1, .682], [nose, .581],
]);
const centre = profile([
  [tail, .804], [-2.1, .822], [-1.92, .823], [-1.58, .855], [-.4, .827], [.75, .783],
  [1.14, .76], [1.55, .717], [1.89, .649], [2.12, .59], [nose, .507],
]);
const crown = profile([[0, 0], [.29, -.006], [.45, .002], [.51, -.006], [.64, -.01], [.8, 0]]);
const shoulder = profile([[.8, 0], [.866, .004], [.93, -.001], [.973, -.014], [.993, -.036], [1, -.065]]);
const flank = profile([
  [0, -.061], [.066, -.038], [.102, -.036], [.17, -.057], [.37, -.072],
  [.585, -.041], [.661, -.026], [.742, -.021], [.898, .001], [.947, .001], [1, 0],
]);

/** From ground to aperture at this longitudinal station. The bottom returns are slightly raked. */
export function clearance(q: number) {
  const d = Math.abs(Math.abs(q) - axle);
  if (d <= arch) return .35 + Math.sqrt(arch * arch - d * d);
  if (d < archEnds) return lerp(.35, sill, (d - arch) / (archEnds - arch));
  return sill;
}

export function sections(a: number, b: number, count: number, fine: boolean) {
  return steps(fine ? count : Math.ceil(count / 2), a, b);
}

/** Each overlay and each panel is evaluated on the same body to keep it fitted as the wheelbase changes. */
export function surfaces({ z, fine }: Car) {
  const foreAft = (u: number, q: number) => z(q) - Math.abs(u) ** 2.9 *
    (.284 * smoothstep(q, 1.77, nose) - .218 * smoothstep(-q, 1.77, -tail));

  function deck(u: number, q: number) {
    const t = Math.abs(u);
    const y = t < glassEdge
      ? lerp(centre(q), crest(q), smoothstep(t, .43, glassEdge)) + crown(t)
      : crest(q) + shoulder(t);
    return p(u * width(q), y, foreAft(u, q));
  }

  function side(s: number, q: number, v: number) {
    const d = Math.abs(Math.abs(q) - axle);
    const flare = 1 - smoothstep(d, .33, .76) + .69 * smoothstep(Math.abs(q), 1.8, 2.15);
    const offset = flank(v) * (1 - .86 * flare);
    return p(s * (width(q) + offset), lerp(sill, crest(q) - .065, v), foreAft(1, q));
  }

  const lower = (q: number) => (clearance(q) - sill) / (crest(q) - .065 - sill);

  function fascia(u: number, end: number, t: number) {
    const q = end > 0 ? nose : tail;
    const point = deck(u, q);
    point.x += u * flank(t) * (1 - .86 * .69);
    point.y = lerp(sill, point.y, t);
    // Roll the crease over the grille. Keep the shared top/side panel boundaries fixed.
    point.z += end * (.018 * smoothstep(t, .55, .88) * (1 - smoothstep(t, .88, 1))) * (1 - u ** 6);
    return point;
  }

  const archStations = (end: number) => {
    const at = end * axle;
    const arc = steps(fine ? 36 : 18, -Math.PI / 2, Math.PI / 2);
    return [at - archEnds, ...arc.map(t => at + arch * Math.sin(t)), at + archEnds];
  };
  const outer = fine ? [.8, .83, .866, .9, .93, .955, .973, .984, .993, 1] : [.8, .866, .93, .973, .993, 1];
  const inner = fine ? steps(16, 0, .8) : steps(8, 0, .8);
  const levels = fine ? steps(16) : steps(8);
  return { deck, side, lower, fascia, archStations, outer, inner, levels };
}

export type Surfaces = ReturnType<typeof surfaces>;
