'use strict';
const boards = window.asterBoards;
const $ = (id) => document.getElementById(id);
const labels = {
  beltPct: 'Ancho del cinturón',
  capePct: 'Ancho de la capa',
  hemPct: 'Ancho del bajo',
  hemToBelt: 'Vuelo relativo',
  beltFromTopPct: 'Nivel del cinturón',
  gapFromTopPct: 'Nivel del bajo',
  visibleBelowPct: 'Bajo a suela',
  headPct: 'Ancho del pelo',
};
const fmt = (n, d = 1) => n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const value = (m, x) => (m === 'hemToBelt' ? fmt(x, 2) + '×' : fmt(x) + ' %');
let view = 'frente',
  metric = 'hemToBelt';
const texts = {
  beltPct: [
    'El cinturón domina la silueta',
    (a, b) =>
      `En esta vista es un ` +
      fmt(100 * (b / a - 1), 0) +
      ' % más ancho al igualar la estatura. En el frente, el ancho dibujado equivale a unos 160 mm a escala del modelo. El torso original ya ocupa 234 mm. Hay que ajustar cuerpo y patrón juntos.',
  ],
  capePct: [
    'La capa sigue a los brazos',
    () =>
      'El patrón se adapta a los hombros del molde. Al bajar los brazos, el ancho 3D de la capa pasa de 642 a 549 mm. El panel lateral sigue casi por completo al húmero. La caída y el corte influyen a la vez.',
  ],
  hemPct: [
    'El bajo ya tiene anchura',
    (a, b) =>
      'La extensión visible supera a la del dibujo en un ' +
      fmt(100 * (b / a - 1), 0) +
      ' % al igualar la estatura. ' +
      (view === 'perfil'
        ? 'Aquí se mide el fondo aparente de la falda.'
        : 'Al abrir todavía más el bajo también aumentaría el tamaño total de la falda.') +
      (view === 'tresCuartos' ? ' El giro del dibujo es aproximado.' : ''),
  ],
  hemToBelt: [
    'Por qué parece más recta',
    (a, b) =>
      'El cinturón creció más que el bajo. Por eso el vuelo relativo se reduce un ' +
      fmt(100 * (1 - b / a), 0) +
      ' %. Conviene recuperar el entalle y revisar el alto de la cintura antes de ensanchar la falda.',
  ],
  beltFromTopPct: [
    'Una cintura más baja',
    (a, b) =>
      'El centro del cinturón cae ' +
      fmt(b - a) +
      ' puntos porcentuales más abajo. El control de cintura de Ara recupera alrededor de 1,6 puntos en la pose base. El resto requiere revisar las proporciones y el corte.',
  ],
  gapFromTopPct: [
    'Dónde empieza la diferencia',
    (a, b, ref, model) =>
      'El centro del bajo cae ' +
      fmt(b - a) +
      ' puntos más abajo. Un ' +
      fmt((100 * (model.beltFromTopPct - ref.beltFromTopPct)) / (b - a), 0) +
      ' % del desfase corresponde al nivel del cinturón. El resto se reparte entre el largo visible y la forma del borde.',
  ],
  visibleBelowPct: [
    'Cuánta pierna queda visible',
    (a, b) =>
      'Desde el centro del bajo hasta las suelas quedan ' +
      fmt(a - b) +
      ' puntos porcentuales menos. Esta distancia cambia también al subir la falda. Por sí sola no mide el largo de los huesos.',
  ],
  headPct: [
    'El contorno del pelo',
    () =>
      'La guía incluye adornos y puntas en el punto más ancho de la cabeza. Para valorar la expresión conviene comparar por separado la apertura de los ojos y dónde se superpone el flequillo.',
  ],
};
const choices = Object.entries(labels).map(([key, label]) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.metric = key;
  for (const s of [label, '', '']) {
    const span = document.createElement('span');
    span.textContent = s;
    button.append(span);
  }
  button.addEventListener('click', () => {
    metric = key;
    render();
  });
  $('metrics').append(button);
  return button;
});
const pressed = (el, on) => el.setAttribute('aria-pressed', String(on));

// Preserve the aspect ratio. Coordinates are in units of 1/1000 of figure height,
// with a margin of 20 above the crown and an axis through x=208.
function place(figure, board, v) {
  const crop = figure.querySelector('.crop'),
    img = crop.querySelector('img');
  if (!img.getAttribute('src')) img.src = board.file;
  const k = 1000 / v.H;
  const sx = (x) => 208 + (x - v.axis) * k,
    sy = (y) => 20 + (y - v.first) * k;
  crop.style.backgroundColor = 'rgb(' + board.bg.join(',') + ')';
  const percent = (x) => x + '%';
  Object.assign(img.style, {
    width: percent((100 * board.width * k) / 416),
    height: percent((100 * board.height * k) / 1040),
    left: percent((100 * sx(0)) / 416),
    top: percent((100 * sy(0)) / 1040),
    clipPath:
      'inset(0 ' +
      percent(100 * (1 - v.bounds[1] / board.width)) +
      ' 0 ' +
      percent((100 * v.bounds[0]) / board.width) +
      ')',
  });
  const svg = figure.querySelector('svg');
  svg.replaceChildren();
  if (!$('guides').checked) return;
  function line(d, style = '') {
    for (const kind of ['halo', 'stroke']) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('class', kind + ' ' + style);
      path.setAttribute('d', d);
      svg.append(path);
    }
  }
  function width(part) {
    const { left, right, y } = v[part],
      l = sx(left),
      r = sx(right),
      h = sy(y);
    line(`M` + l + ' ' + h + ' H' + r + ' M' + l + ' ' + (h - 10) + ' v20 M' + r + ' ' + (h - 10) + ' v20');
  }
  function level(y) {
    line('M16 ' + y + ' H400', 'level');
  }
  function vertical(y1, y2) {
    const x = figure.classList.contains('concept') ? 19 : 397;
    level(y1);
    level(y2);
    line('M' + x + ' ' + y1 + ' V' + y2 + ' M' + (x - 7) + ' ' + y1 + ' h14 M' + (x - 7) + ' ' + y2 + ' h14');
  }
  switch (metric) {
    case 'beltPct':
      width('belt');
      break;
    case 'capePct':
      width('cape');
      break;
    case 'hemPct':
      width('hem');
      break;
    case 'headPct':
      width('head');
      break;
    case 'hemToBelt':
      width('belt');
      width('hem');
      break;
    case 'beltFromTopPct':
      vertical(20, sy(v.belt.y));
      break;
    case 'gapFromTopPct':
      vertical(20, sy(v.gap));
      break;
    case 'visibleBelowPct':
      vertical(sy(v.gap), 1020);
      break;
  }
}
function render() {
  const [a, b] = boards.map((x) => x.views[view].stats);
  if (a[metric] === undefined || b[metric] === undefined) metric = 'hemPct';
  for (const el of $('views').children) pressed(el, el.dataset.view === view);
  for (const el of choices) {
    const key = el.dataset.metric;
    el.hidden = a[key] === undefined || b[key] === undefined;
    pressed(el, key === metric);
    if (el.hidden) continue;
    el.children[1].textContent = value(key, a[key]);
    el.children[2].textContent = value(key, b[key]);
    el.setAttribute(
      'aria-label',
      labels[key] + '. Dibujo ' + value(key, a[key]) + '. Modelo ' + value(key, b[key]),
    );
  }
  const [title, description] = texts[metric];
  $('topic').textContent = title;
  $('detail').textContent = description(a[metric], b[metric], a, b);
  boards.forEach((board, i) => {
    const v = board.views[view];
    $('n' + i).textContent = value(metric, v.stats[metric]);
    place($('art').children[i], board, v);
  });
}
for (const item of $('views').children)
  item.addEventListener('click', () => {
    view = item.dataset.view;
    render();
  });
function updateOpacity() {
  $('opacity').textContent = $('alpha').value + ' %';
  $('art').style.setProperty('--alpha', $('alpha').valueAsNumber / 100);
}
for (const el of [$('pair'), $('over')])
  el.addEventListener('click', () => {
    const overlay = el.id === 'over';
    pressed($('pair'), !overlay);
    pressed($('over'), overlay);
    $('blend').hidden = !overlay;
    $('art').classList.toggle('overlay', overlay);
    updateOpacity();
  });
$('guides').addEventListener('change', render);
$('alpha').addEventListener('input', updateOpacity);
render();
