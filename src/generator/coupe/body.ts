import { type Group } from 'three';
import { block, type Car, group, lerp, p, panel, sideName, sides, steps, trim } from './geometry';
import { archEnds, glassEdge, hinge, latch, nose, rearDeck, sections, sill, type Surfaces, tail } from './surface';
import { axle } from './wheels';

/** Cabin-side belt, undertray and complete wheel openings. The doors detach from both surfaces. */
export function body(car: Car, surface: Surfaces) {
  const { root, chassis, m, fine, z } = car;
  const { deck, side, lower, fascia, archStations, outer, inner, levels } = surface;
  const aft = archStations(-1), fore = archStations(1);
  const from = (a: number, b: number, n: number) => sections(a, b, n, fine).slice(1);
  const rear = [...sections(tail, aft[0], 12, fine), ...aft.slice(1), ...from(aft.at(-1)!, latch, 5)];
  rear.push(rearDeck);
  rear.sort((a, b) => a - b);
  const centre = sections(latch, hinge, 22, fine);
  const front = [hinge, ...from(hinge, fore[0], 6), ...fore.slice(1), ...from(fore.at(-1)!, nose, 16)];
  const doors = new Map<number, Group>();

  for (const s of sides) {
    const origin = side(s, hinge, .9);
    const door = group(root, 'Door ' + sideName(s), origin, 'door');
    door.userData.ara_side = sideName(s);
    // Generate in common design coordinates, but batch into the door's own hinge frame.
    const local = group(door, 'Inner frame', origin.clone().negate());
    doors.set(s, local);
    const part = (parent: Group, stations: number[]) => {
      panel(parent, m.body, stations, levels, (q, t) => side(s, q, lerp(lower(q), 1, t)), s > 0);
      panel(parent, m.body, outer, stations, (u, q) => deck(s * u, q), s > 0);
    };
    part(chassis, rear);
    part(local, centre);
    part(chassis, front);

    // Real end faces and trim close the door without a duplicate body behind it.
    const lining = (q: number, t: number) => {
      const point = deck(s * glassEdge, q);
      point.x -= s * .04;
      point.y = lerp(.178, point.y, t);
      return point;
    };
    for (const q of [latch, hinge]) {
      panel(local, m.carbon, levels, [0, 1], (t, w) => side(s, q, t).lerp(lining(q, t), w));
      trim(local, m.black, levels.map(v => side(s, q, v)).concat(outer.slice(0, -1).reverse().map(u => deck(s * u, q))), .0034);
      const post = q === hinge ? .031 : -.031;
      block(chassis, m.carbon, p(s * .762, .469, z(q) + post), .2, .625, .06, .015);
    }
    panel(local, m.carbon, centre, [0, 1], (q, t) => lining(q, t));
    panel(local, m.carbon, centre, [0, 1], (q, t) => side(s, q, 0).lerp(lining(q, 0), t));
    panel(local, m.carbon, centre, [0, 1], (q, t) => deck(s * glassEdge, q).lerp(lining(q, 1), t));
    block(local, m.leather, p(s * .705, .51, 0), .045, .26, z(1.24), .021);
    block(local, m.carbon, p(s * .672, .451, z(.016)), .093, .067, .76, .028);
    block(local, m.steel, p(s * .673, .593, z(.234)), .031, .021, .146, .009);
    block(local, m.gloss, side(s, -.48, .81), .032, .043, .194, .014);
    block(local, m.silver, side(s, -.48, .812).add(p(s * .016, 0, 0)), .018, .019, .15, .008);

    // With the door open the scuff plate, kick panel and rear side trim are fully visible.
    block(chassis, m.carbon, p(s * .777, .156, 0), .177, .082, z(hinge) - z(latch), .02);
    block(chassis, m.steel, p(s * .791, .197, 0), .049, .005, .786);
    for (const qs of [sections(rearDeck, latch, 19, fine), sections(hinge, .881, 5, fine)]) {
      panel(chassis, m.suede, qs, [0, 1], (q, v) => {
        const pt = deck(s * glassEdge, q);
        return pt.lerp(p(.695 * s, q < 0 ? .598 : .142, z(q)), v);
      }, s > 0);
    }

    for (const qs of [aft, fore]) {
      const edge = (q: number) => side(s, q, lower(q));
      panel(chassis, m.carbon, qs, [0, 1], (q, t) => {
        const point = edge(q);
        point.x = lerp(point.x, s * .535, t);
        return point;
      });
      trim(chassis, m.body, qs.map(edge), .008);
      panel(chassis, m.carbon, qs, [0, 1], (q, t) => {
        const point = edge(q);
        point.x = s * .554;
        point.y = lerp(.128, point.y + .012, t);
        return point;
      });
    }
    const rocker = sections(-axle + archEnds, axle - archEnds, 18, fine);
    const lip = (q: number, v: number) => {
      const pt = side(s, q, 0);
      pt.x += s * (.026 + .028 * Math.sin(v * Math.PI));
      pt.y = .109 + .053 * v + .065 * Math.max(0, -q) ** 5;
      return pt;
    };
    panel(chassis, m.carbon, rocker, steps(4), lip, s > 0);
    panel(chassis, m.carbon, rocker, [0, 1], (q, t) => lip(q, 0).lerp(p(s * .55, .119, z(q)), t));
    panel(chassis, m.body, rocker, [0, 1], (q, t) => lip(q, 1).lerp(side(s, q, .04), t));
    panel(chassis, m.carbon, rocker, [0, 1], (q, t) => lip(q, .936).lerp(p(s * .831, .172, z(q)), t));
    trim(chassis, m.gunmetal, rocker.map(q => lip(q, .19)), .006);
    for (const q of [rocker[0], rocker.at(-1)!]) {
      panel(chassis, m.carbon, steps(4), [0, 1], (v, t) => lip(q, v).lerp(p(s * .815, .12 + .071 * v, z(q)), t));
    }
    if (s < 0) {
      const flap = steps(fine ? 36 : 16, 0, Math.PI * 2);
      trim(chassis, m.black, flap.map(t => side(s, -.828 + .076 * Math.sin(t), .716 + .111 * Math.cos(t))), .003);
    }
  }

  // The bonnet and hatch stop at the curved foot of their respective windscreens.
  for (const end of sides) {
    const q = end > 0 ? nose : tail;
    const across = [...inner, ...outer.slice(1)];
    const us = [...across.slice(1).reverse().map(t => -t), ...across];
    panel(chassis, m.body, us, levels, (u, t) => fascia(u, end, t), end < 0);
    const centreU = [...inner.slice(1).reverse().map(t => -t), ...inner];
    const foot = end > 0 ? hinge : rearDeck;
    const stations = end > 0 ? front : rear.filter(q => q <= rearDeck).reverse();
    const lengths = stations.map(s => (s - foot) / (q - foot));
    panel(chassis, m.body, centreU, lengths, (u, t) =>
      deck(u, lerp(glassFoot(end, u / glassEdge), q, t)), end > 0);
    const floorEnd = end * (axle + archEnds);
    panel(chassis, m.carbon, us, steps(6), (u, t) =>
      fascia(u, end, 0).lerp(p(u * .9, sill, z(floorEnd)), t));
  }
  block(chassis, m.carbon, p(0, .097, 0), 1.125, .022, z(nose - .29) - z(tail + .29), .009);
  block(chassis, m.suede, p(0, .101, 0), 1.62, .024, z(axle - archEnds) * 2, .009);
  block(chassis, m.carbon, p(0, .432, z(-.785)), 1.55, .54, .088, .032);
  block(chassis, m.suede, p(0, .747, z(-1.233)), 1.556, .098, .993, .03);
  return doors;
}

export const glassFoot = (end: number, u: number) => end > 0 ? hinge + .157 * (1 - u * u) : rearDeck - .116 * (1 - u * u);
