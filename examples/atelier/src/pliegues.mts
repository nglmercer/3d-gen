/** Cintura, tablas, enagua, faldones y bordado de Camelia. Se ejecuta sólo al crear el paquete. */
import type { AssetLibrary } from '../../../src/core/assets';
import type { TypedArray } from '../../../src/core/pack';
import { applyTargets, targetWeights } from '../../../src/core/morph';
import { DEFAULT_PARAMS } from '../../../src/core/params';
import { panelAt } from './panel.mjs';

// Altura, semiancho, semifondo, centro Z sobre el molde femenino en mm.
// De la última fila hacia abajo, el vuelo sigue la cadera. Tomar una pierna
// distinta para cada punto del bajo invertiría las vueltas al cambiar de talla.
const guides = [
  [1015, 118, 87, 51],
  [968, 146, 91, 38],
  [921, 160, 99, 23],
  [870, 166, 105, 11],
];
const sectors = 16, tau = 2 * Math.PI;

export function fitPleats(lib: AssetLibrary, arrays: Record<string, TypedArray>) {
  const { faceVerts, faceUVs, uvs, refs, weights, offsets } = arrays;
  const panel = new Uint8Array(refs.length / 3);
  for (let i = 0; i < faceVerts.length; i++) {
    const uv = 2 * faceUVs[i];
    panel[faceVerts[i]] = panelAt(uvs[uv], 1 - uvs[uv + 1]);
  }
  const sliders = new Map(lib.catalog.sliders.flatMap((g) => g.sliders.map((s) => [s.id, s] as const)));
  const body = applyTargets(lib, targetWeights({ ...DEFAULT_PARAMS, gender: 0 }, sliders));
  const floor = (lib.base.arrays.faceVerts as Uint32Array).reduce((y, v) => Math.min(y, body[3 * v + 1]), Infinity);
  const tights = new Set(lib.base.arrays.tights as Uint16Array);
  if (!tights.size) throw new Error('Falta la malla auxiliar del molde de Ara');

  // Cada nodo de la retícula corresponde a un punto real de la malla auxiliar.
  // Se buscan 64 anclas una vez, desde la cintura hasta la cadera, sin índices fijos.
  const ring = guides.map(([h, w, b, z]) => Array.from({ length: sectors }, (_, j) => {
    const a = (j + .5) * tau / sectors, x = Math.sin(a) * w, front = Math.cos(a) * b + z;
    let best = Infinity, vertex = -1;
    for (const v of tights) {
      const d = (body[3 * v] * 100 - x) ** 2 + ((body[3 * v + 1] - floor) * 100 - h) ** 2
        + (body[3 * v + 2] * 100 - front) ** 2;
      if (d < best) { vertex = v; best = d; }
    }
    return vertex;
  }));

  // Recuperar la posición cosida en decímetros. Después de cambiar las tres
  // referencias de Ara, recalcular el desplazamiento para conservar esa forma.
  function base(i: number, axis: number) {
    return body[3 * refs[i] + axis] * weights[i]
      + body[3 * refs[i + 1] + axis] * weights[i + 1]
      + body[3 * refs[i + 2] + axis] * weights[i + 2];
  }
  for (let v = 0; v < panel.length; v++) {
    if (panel[v] < 82 || panel[v] > 132) continue;
    const i = 3 * v;
    const p = [0, 1, 2].map(d => base(i, d) + offsets[i + d]);
    const y = (p[1] - floor) * 100;
    // Encajar la cabeza del paño bordado en el espacio bajo el faldón del
    // jubón. Dejar 3.528 mm en cada eje por encima de la cadera, sin escalón.
    if (panel[v] >= 116 && y > 904) {
      const lift = .03528 * Math.min(1, (y - 904) / 34);
      p[0] += lift;
      p[2] += lift;
    }
    let j = 0;
    while (j + 2 < guides.length && y < guides[j + 1][0]) j++;
    const t = Math.max(0, Math.min(1, (guides[j][0] - y) / (guides[j][0] - guides[j + 1][0])));
    const z = guides[j][3] * (1 - t) + guides[j + 1][3] * t;
    const arc = sectors * (1 + Math.atan2(100 * p[0], 1.25 * (100 * p[2] - z)) / tau) - .5;
    const k = Math.floor(arc), s = arc - k;
    // Dos triángulos por celda. Los pesos baricéntricos coinciden sobre la
    // diagonal y el último sector comparte sus dos anclas con el primero.
    const corners = s + t > 1
      ? [[j + 1, k + 1, s + t - 1], [j, k + 1, 1 - t], [j + 1, k, 1 - s]]
      : [[j, k, 1 - t - s], [j, k + 1, s], [j + 1, k, t]];
    for (let f = 0; f < 3; f++) {
      const [row, col, w] = corners[f];
      refs[i + f] = ring[row][col % sectors];
      weights[i + f] = w;
    }
    for (let d = 0; d < 3; d++) offsets[i + d] = p[d] - base(i, d);
  }
}
