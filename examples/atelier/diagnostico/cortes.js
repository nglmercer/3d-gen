'use strict';
const $ = (id) => document.getElementById(id);
const cuts = window.asterCuts;
const press = (el, on) => el.setAttribute('aria-pressed', String(on));
const fmt = (n, d = 2) => n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const width = (segments) => {
  const x = segments.filter((_, i) => i % 2 === 0);
  return (Math.max(...x) - Math.min(...x)) / 100;
};
const parts = {
  skirt: ['Falda exterior', 'Enagua', 600, 20],
  waist: ['Cinturón', 'Torso', 380, 55],
  neck: ['Gola', 'Piel', 285, 24],
};
const phases = {
  obj: 'Patrón de Blender sobre el molde original, antes de ajustarlo en Ara.',
  glb_reposo: 'Atelier.glb en la pose A, con el calzado y el ajuste al cuerpo.',
  glb_idle_10: 'Reposo animado a 0,33 s con los brazos hacia abajo.',
};
let zone = 'skirt',
  stage = 'obj',
  level = 3,
  focus = false,
  index = 0;
const lines = (coords) => {
  let path = '';
  for (let i = 0; i < coords.length; i += 4)
    path +=
      'M' +
      coords[i] / 100 +
      ' ' +
      coords[i + 1] / 100 +
      'L' +
      coords[i + 2] / 100 +
      ' ' +
      coords[i + 3] / 100;
  return path;
};
function draw(cut) {
  const [, , span, center] = parts[zone];
  const w = focus ? span / 10 : span,
    h = w * 0.8;
  const closest = cut.pair && !cut.hits.length;
  const middle = i => closest ? (cut.pair[i] + cut.pair[i + 2]) / 200 : cut.hits[2 * index + i] / 100;
  const x = (focus ? middle(0) : 0) - w / 2;
  const y = (focus ? middle(1) : center) - h / 2;
  $('closest').setAttribute('d', closest ? lines(cut.pair) : '');
  $('cross').textContent = closest ? fmt(cut.gap) + ' mm' : 'Cruces';
  const step = focus ? 5 : zone === 'skirt' ? 50 : 25;
  $('plot').setAttribute('viewBox', [x, y, w, h].join(' '));
  $('zoom').textContent = focus ? 'Detalle ×10' : '';
  $('bar').style.width = (100 * step) / w + '%';
  $('units').textContent = step + ' mm';
  let grid = '';
  for (let i = Math.ceil(x / step) * step; i < x + w; i += step) grid += 'M' + i + ' ' + y + 'v' + h;
  for (let j = Math.ceil(y / step) * step; j < y + h; j += step) grid += 'M' + x + ' ' + j + 'h' + w;
  $('gridlines').setAttribute('d', grid);
  $('midline').setAttribute('d', 'M0 ' + y + 'v' + h);
  $('limit').setAttribute('d', zone === 'waist' ? 'M-80 ' + y + 'v' + h + ' M80 ' + y + 'v' + h : '');
  $('outerPath').setAttribute('d', lines(cut.outer));
  $('innerPath').setAttribute('d', lines(cut.inner));
  const group = $('hits');
  group.replaceChildren();
  if (cut.hits)
    for (let i = 0; i < cut.hits.length; i += 2) {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', cut.hits[i] / 100);
      dot.setAttribute('cy', cut.hits[i + 1] / 100);
      const selected = focus && i === index * 2;
      dot.setAttribute('r', w * (selected ? 0.016 : focus ? 0.006 : 0.005));
      if (selected) dot.classList.add('current');
      group.append(dot);
    }
  const count = (cut.hits?.length ?? 0) / 2;
  $('lens').hidden = !count && !closest;
  $('stepper').hidden = !focus || !count;
  $('focus').textContent = focus ? 'Ver todo' : closest ? 'Ampliar separación' : 'Ampliar cruce';
  press($('focus'), focus);
  $('index').textContent = focus ? index + 1 + ' / ' + count : '';
  $('plotDesc').textContent = [
    parts[zone][0],
    parts[zone][1],
    phases[stage],
    fmt(cut.y) + ' mm',
    count ? count + ' cruces' : '',
    closest ? 'Separación mínima de ' + fmt(cut.gap) + ' mm' : focus ? 'Detalle del cruce ' + (index + 1) : '',
  ].join(' ');
}
const buttons = Array.from({ length: 5 }, (_, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.append(document.createElement('span'), document.createElement('span'));
  button.addEventListener('click', () => {
    level = i;
    reset();
  });
  $('levels').append(button);
  return button;
});
function render() {
  const available = cuts[zone];
  const [outside, inside] = parts[zone];
  if (!available.some((c) => c.stage === stage)) stage = available[0].stage;
  const rows = available.filter((c) => c.stage === stage);
  const cut = rows[zone === 'skirt' ? level : 0];
  for (const b of $('zones').children) press(b, b.dataset.zone === zone);
  for (const b of $('stages').children) {
    b.hidden = !available.some((c) => c.stage === b.dataset.stage);
    press(b, b.dataset.stage === stage);
  }
  $('stageText').textContent = phases[stage];
  $('outer').textContent = $('outerName').textContent = outside;
  $('inner').textContent = $('innerName').textContent = inside;
  $('target').hidden = zone !== 'waist';
  $('cross').hidden = $('heights').hidden = zone !== 'skirt';
  $('dimensions').hidden = zone === 'skirt';
  if (zone === 'skirt') {
    for (const [i, row] of rows.entries()) {
      const b = buttons[i];
      b.firstElementChild.textContent = fmt(row.y, 1) + ' mm';
      b.lastElementChild.textContent = row.hits.length / 2 + ' cruces';
      press(b, i === level);
    }
    $('title').textContent = cut.hits.length / 2 + ' cruces en este corte';
    $('text').textContent =
      (cut.pair ? 'La distancia mínima en el plano es de ' + fmt(cut.gap) + ' mm. ' : '') +
      (stage === 'obj'
        ? 'El forro sigue la cara interior de los pliegues. El cálculo se repite con las dos diagonales de cada cuadrilátero.'
        : 'La sección conserva la altura relativa sobre la enagua. Comprueba también la separación durante la marcha y la carrera en el informe.');
  } else {
    $('outerWidth').textContent = fmt(width(cut.outer)) + ' mm';
    $('innerWidth').textContent = fmt(width(cut.inner)) + ' mm';
    $('title').textContent = 'Corte a ' + fmt(cut.y, 0) + ' mm';
    $('text').textContent =
      zone === 'waist'
        ? 'Las guías marcan el ancho del cinturón dibujado al escalarlo a la altura del modelo. Este molde usa anatomía estándar. En el GLB se estrechan juntos el cuerpo y el patrón.'
        : 'El ala del cuello se abre al bajar los brazos. El corte conserva la altura sobre el suelo y puede atravesar otro tramo de la gola. Los anchos no miden la holgura mínima.';
  }
  draw(cut);
}
function reset() {
  index = 0;
  focus = false;
  render();
}
for (const b of $('zones').children)
  b.addEventListener('click', () => {
    zone = b.dataset.zone;
    reset();
  });
for (const b of $('stages').children)
  b.addEventListener('click', () => {
    stage = b.dataset.stage;
    reset();
  });
$('focus').addEventListener('click', () => {
  focus = !focus;
  render();
});
for (const id of ['prev', 'next'])
  $(id).addEventListener('click', () => {
    const n = cuts.skirt.filter((c) => c.stage === stage)[level].hits.length / 2;
    if (!n) return;
    index = (index + n + (id === 'prev' ? -1 : 1)) % n;
    render();
  });
render();
