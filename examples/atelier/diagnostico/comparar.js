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
function relative(a,b) {
  return 'La diferencia relativa es del ' + fmt(Math.abs(100*(b/a-1))) + ' %. ';
}
function level(a,b) {
  return 'Los niveles difieren en ' + fmt(Math.abs(b-a),2) + ' puntos porcentuales de la estatura. ';
}
const texts = {
  beltPct: ['Ancho de la cintura', (a,b) => relative(a,b) +
    'El cuerpo y el cinturón se adaptan a la misma curva. El molde estándar de Ara puede verse en los cortes de la cintura.'],
  capePct: ['Caída de la capa', (a,b) => relative(a,b) +
    'La unión con el torso se mantiene en la clavícula. El lateral acompaña una parte del giro del brazo para dar espacio a la manga.'],
  hemPct: ['Contorno del bajo', (a,b) => relative(a,b) +
    (view === 'perfil' ? 'La proyección lateral permite estimar el fondo de la falda.' :
     view === 'tresCuartos' ? 'En este ángulo el guante puede unirse al contorno visible. El giro de la ilustración es aproximado.' :
     'La medida incluye el borde de los pliegues. El forro azul asoma entre ellos.')],
  hemToBelt: ['Vuelo de la falda', (a,b) =>
    'El bajo mide ' + fmt(a,2) + ' veces el ancho del cinturón en el dibujo y ' + fmt(b,2) +
    ' veces en el GLB. La proporción depende a la vez del entalle y de la apertura de los pliegues.'],
  beltFromTopPct: ['Altura de la cintura', (a,b) => level(a,b) +
    'La guía horizontal pasa por el centro del cinturón. La posición de la cadera cambia junto con el largo de las piernas.'],
  gapFromTopPct: ['Altura del bajo', (a,b) => level(a,b) +
    'La primera abertura continua entre las piernas marca el final del forro en el centro. Las puntas laterales del encaje pueden quedar más abajo.'],
  visibleBelowPct: ['Pierna visible', (a,b) => level(a,b) +
    'Esta distancia cambia con el largo de la falda, el tacón y la postura. No equivale a la longitud de los huesos.'],
  headPct: ['Contorno del pelo', (a,b) => relative(a,b) +
    'La guía incluye adornos y mechones sueltos. La cara y el flequillo se pueden inspeccionar en el encuadre de rostro del visor 3D.'],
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
function difference() {
  const {scores, bits} = window.asterContours[view];
  const percent = n => (100*n).toFixed(1).replace('.',',') + ' %';
  const labels = {head:'Cabeza', jacket:'Chaqueta', skirtAndArms:'Falda y brazos', legs:'Piernas', boots:'Botines'};
  $('summary').textContent = 'Silueta compartida  ·  ' + percent(scores.full);
  const output = $('breakdown');
  output.replaceChildren();
  for (const [k, label] of Object.entries(labels)) {
    const line = document.createElement('div');
    const bar = document.createElement('span');
    const figure = document.createElement('b');
    bar.style.setProperty('--amount', (100*scores[k])+'%');
    figure.textContent = percent(scores[k]);
    line.append(label,bar,figure);
    output.append(line);
  }
  const canvas = $('silhouette'), ctx = canvas.getContext('2d');
  const sample = atob(bits), raster = ctx.createImageData(500,1000);
  const colors = [[250,249,247],[4,150,145],[218,48,90],[54,50,74]];
  for (let n = 0; n < 500000; n++) {
    const color = colors[(sample.charCodeAt(n>>2) >> (2*(n%4))) & 3];
    raster.data.set(color,n*4);
    raster.data[n*4+3]=255;
  }
  ctx.putImageData(raster,0,20);
}

function render() {
  if (!$('differences').hidden) difference();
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
const modes = [$('pair'), $('over'), $('diff')];
for (const el of modes)
  el.addEventListener('click', () => {
    const overlay = el.id === 'over';
    const diff = el.id === 'diff';
    for (const item of modes) pressed(item, item === el);
    $('art').hidden = diff;
    $('differences').hidden = $('regions').hidden = !diff;
    for (const item of document.querySelectorAll('.guides,.table,.note,.panel .intro')) item.hidden = diff;
    if (diff) difference();
    $('blend').hidden = !overlay;
    $('art').classList.toggle('overlay', overlay);
    updateOpacity();
  });
$('guides').addEventListener('change', render);
$('alpha').addEventListener('input', updateOpacity);
render();
