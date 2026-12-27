import { panelAt } from './panel.mjs';

function fade(start, end, x) {
  const t = Math.max(0, Math.min(1, (x - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

/** Camelia, en metros y con +Z hacia delante. Cada peso es la fracción que
 * cede el padre a su bisagra. El giro positivo separa la tela del cuerpo. */
export function clothGroups({ position, texcoord, indices, skinIndex, skinWeight, bones }) {
  // El atlas separa el raso, el forro, los galones, las hombreras y el
  // bordado de la espalda (34–52). Cada cola de seda incluye su filete.
  const cape = [],
    right = [],
    left = [];
  for (const i of new Set(indices)) {
    const panel = panelAt(texcoord[2 * i], texcoord[2 * i + 1]);
    if (panel >= 34 && panel <= 52) cape.push(i);
    else if (panel === 65 || panel === 66) right.push(i);
    else if (panel === 71 || panel === 72) left.push(i);
  }

  // Medir la prenda ya ajustada a cada cuerpo. No usar alturas absolutas
  // ni depender del orden en que se exporten los vértices de las costuras.
  function bounds(points) {
    let width = 0,
      top = -Infinity,
      bottom = Infinity,
      back = Infinity,
      front = -Infinity;
    for (const i of points) {
      width = Math.max(width, Math.abs(position[3 * i]));
      top = Math.max(top, position[3 * i + 1]);
      bottom = Math.min(bottom, position[3 * i + 1]);
      back = Math.min(back, position[3 * i + 2]);
      front = Math.max(front, position[3 * i + 2]);
    }
    return { width, top, height: top - bottom, back, front };
  }

  const groups = [];
  function add(points, spec, fraction) {
    const parent = bones.findIndex((b) => b.name === spec.parent);
    if (parent < 0) return;
    const vertices = [];
    for (const i of points) {
      const weight = fraction(position[3 * i], position[3 * i + 1], position[3 * i + 2]);
      if (!(weight > 0)) continue;
      for (let k = 4 * i; k < 4 * i + 4; k++) {
        if (skinIndex[k] !== parent || skinWeight[k] <= 0) continue;
        vertices.push([i, weight]);
        break;
      }
    }
    if (vertices.length) groups.push({ ...spec, vertices });
  }

  if (cape.length) {
    const { width, top, height, back, front } = bounds(cape);
    // Una sola bisagra a ambos lados de la costura central, también para
    // la rosa de los vientos. Recoger el forro donde roza los costadillos.
    add(
      cape,
      {
        name: 'ClothCapeBack',
        parent: 'Spine2',
        axis: [1, 0, 0],
        pivot: [0, top - 0.24 * height, back * 0.82],
        length: 0.76 * height,
        maxAngle: 0.07,
        note: 'Pico trasero de la esclavina, forro y bordado.',
      },
      (x, y, z) =>
        fade(0.24, 0.63, (top - y) / height) * fade(0.27, 0.07, Math.abs(x) / width) * fade(0.3, 0.78, z / back)
    );

    // Entre el 27 % y el 64 % del semiancho conservar el reparto original
    // entre pecho y hombro. El forro se apoya aquí en la levita al posar.
    for (const [side, sign] of [
      ['Right', -1],
      ['Left', 1],
    ]) {
      add(
        cape,
        {
          name: 'ClothCape' + side,
          parent: side + 'Mantle',
          axis: [0, 0, sign],
          pivot: [sign * 0.66 * width, top - 0.27 * height, (front + back) / 2],
          length: Math.hypot(0.34 * width, 0.53 * height),
          maxAngle: 0.1,
          note: 'Ala de la esclavina sobre el brazo, con galón y forro.',
        },
        (x, y) => fade(0.64, 0.97, (sign * x) / width) * fade(0.24, 0.7, (top - y) / height)
      );
    }
  }

  // Las colas se apoyan en la pechera hasta pasada la mitad de su caída.
  // Fijar el canto interior junto a la otra cola y abrir las puntas al girar.
  for (const [side, sign, points] of [
    ['Right', -1, right],
    ['Left', 1, left],
  ]) {
    if (!points.length) continue;
    const { width, top, height, back, front } = bounds(points);
    add(
      points,
      {
        name: 'ClothBow' + side,
        parent: 'Spine2',
        axis: [-0.96, 0, sign * 0.28],
        pivot: [sign * 0.5 * width, top - 0.57 * height, back + 0.55 * (front - back)],
        length: Math.hypot(0.43 * height, 0.45 * (front - back)),
        maxAngle: 0.18,
        note: 'Punta del corbatín y su filete de seda.',
      },
      (x, y) => fade(0.57, 0.91, (top - y) / height) * fade(0.01, 0.2, (sign * x) / width)
    );
  }
  return groups;
}
