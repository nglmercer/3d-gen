/** Patrón de Camelia. Los índices del atlas sólo identifican piezas durante la importación. */
import type { AssetLibrary } from '../../../src/core/assets';
import type { TypedArray } from '../../../src/core/pack';
import { panelAt } from './panel.mjs';
import { REGION } from '../../../src/core/garments/body';
import { SLEEVE } from '../../../src/core/garments/sleeves';
import { smoothstep } from '../../../src/core/math';

type Arrays = Record<string, TypedArray>;
type Graph = Map<number, Map<number, number>>;

// Una vuelta entera de seda recibe el mismo peso. Sus dos costuras usan la misma curva.
// La fila 59 pasa por la articulación y la 80 es ya parte del abullonado del antebrazo.
function mark(row: number): number {
  if (row < 33) return SLEEVE.crown + Math.round((SLEEVE.arm - SLEEVE.crown) * smoothstep(21, 33, row));
  const x = Math.min(1, Math.abs(row - 59) / (row < 59 ? 26 : 21));
  const t = 0.4 * x + 0.6 * smoothstep(0, 1, x);
  return SLEEVE.elbow + Math.sign(row - 59) * Math.round((SLEEVE.cuff - SLEEVE.elbow) * t);
}

/** Reconstruir el cilindro por aristas de cuadriláteros. Rechazar una sisa descosida,
 * una manga parcial o un atlas desplazado antes de modificar la máscara del cuerpo. */
function tube(graph: Graph, width: number, side: number, x: (v: number) => number, marks: Uint8Array, elbow: number) {
  const fail = () => { throw new Error('La manga y sus costuras deben cerrar 107 anillos de ' + width + ' puntos'); };
  const ends = [...graph.keys()].filter(v => graph.get(v)!.size === 3).sort((a, b) => side * (x(a) - x(b)));
  if (ends.length !== 2 * width || graph.size !== width * 107 || side * x(ends[0]) <= 0 ||
      side * x(ends[width - 1]) >= elbow || side * x(ends[width]) <= elbow) fail();
  let ring = new Set(ends.slice(0, width));
  for (let row = 0; row < 107; row++) {
    if (ring.size !== width) fail();
    const next = new Set<number>();
    for (const v of ring) {
      const neighbours = graph.get(v)!;
      const edge = row === 0 || row === 106;
      let same = 0;
      for (const [n, faces] of neighbours) {
        // Cada arista debe unir dos caras salvo en los dos extremos.
        if (faces !== (edge && ring.has(n) ? 1 : 2)) fail();
        if (ring.has(n)) same++;
        else if (!marks[n]) next.add(n);
      }
      if (neighbours.size !== (edge ? 3 : 4) || same !== 2) fail();
      marks[v] = mark(row);
    }
    ring = next;
  }
  if (ring.size) fail();
}

export function fitSleeves(lib: AssetLibrary, arrays: Arrays): number {
  const { faceVerts, faceUVs, faceSizes, uvs, refs, offsets, weights } = arrays;
  const marks = new Uint8Array(refs.length / 3);
  const tubes = new Map<number, Graph>([157, 158, 159, 163, 164, 165].map(k => [k, new Map()]));
  const tile = (corner: number) => {
    const uv = 2 * faceUVs[corner];
    return panelAt(uvs[uv], 1 - uvs[uv + 1]);
  };
  let c = 0;
  for (const count of faceSizes) {
    const panel = tile(c);
    for (let i = 1; i < count; i++)
      if (tile(c + i) !== panel) throw new Error('Una cara cruza dos paneles del atlas');
    const graph = tubes.get(panel);
    if (graph && count === 4) {
      for (let i = 0; i < count; i++) {
        const v = faceVerts[c + i];
        if (!graph.has(v)) graph.set(v, new Map());
        const adjacent = graph.get(v)!;
        for (const j of [(i+1)%4, (i+3)%4]) {
          const n = faceVerts[c + j];
          adjacent.set(n, (adjacent.get(n) ?? 0) + 1);
        }
      }
    } else {
      const flag = panel <= 9 ? SLEEVE.bodice : panel >= 34 && panel <= 52 ? SLEEVE.cape :
        (panel >= 160 && panel <= 162) || (panel >= 166 && panel <= 168) ? SLEEVE.cuff : 0;
      if (flag) for (let i = 0; i < count; i++) marks[faceVerts[c + i]] = flag;
    }
    c += count;
  }
  const body = lib.base.arrays;
  const x = (v: number) => {
    let p = offsets[3 * v];
    for (let k = 3 * v; k < 3 * v + 3; k++) p += body.positions[3 * refs[k]] * weights[k];
    return p;
  };
  for (const [id, graph] of tubes) {
    const side = id < 163 ? 'R' : 'L';
    const joint = lib.base.meta.joints['lowerarm01.' + side + '____head'];
    const elbow = Math.abs(joint.reduce((s, i) => s + body.positions[3 * i], 0) / joint.length);
    tube(graph, id === 157 || id === 163 ? 72 : 5, id < 163 ? -1 : 1, x, marks, elbow);
  }

  // El ajuste automático conserva piel junto a la sisa. Añadir sólo los dos brazos cubiertos
  // y el único anillo de torso que comparte cara con ellos. No propagar por la máscara.
  const hidden = new Set(arrays.deleteVerts);
  const previous = hidden.size;
  for (let i = 0; i < body.faceVerts.length; i += 4) {
    const face = body.faceVerts.subarray(i, i + 4);
    if (face.some(v => body.regions[v] === REGION.upperarm))
      for (const v of face) if (body.regions[v] === REGION.upperarm || body.regions[v] === REGION.torso) hidden.add(v);
  }
  arrays.deleteVerts = Uint32Array.from(hidden).sort();
  arrays.sleeves = marks;
  return hidden.size - previous;
}
