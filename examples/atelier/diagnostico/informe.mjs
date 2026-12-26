// Build only from the trusted study shipped with this example.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const { marked } = createRequire(resolve('package.json'))('marked');
const dir = import.meta.dirname;
const input = readFileSync(resolve(dir, 'LIMITES.md'), 'utf8');
const labels = [
  'Silueta',
  'Patrón y cuerpo',
  'Forro',
  'Manga',
  'Motor y física',
  'Acabado',
  'Herramientas',
  'Reproducir',
];
let current = 0;
const body = marked
  .parse(input, { gfm: true })
  .replaceAll('<table>', '<div class="data"><table>')
  .replaceAll('</table>', '</table></div>')
  .replaceAll('<h2>', () => '<h2 id="parte-' + ++current + '">')
  .replaceAll('<img ', '<img loading="lazy" ');
assert.equal(current, labels.length);
const outline = labels.map((t, i) => '<a href="#parte-' + (i + 1) + '">' + t + '</a>').join('\n');
const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Aster · Informe del vestuario</title>
<link rel="stylesheet" href="comparar.css">
<style>
main{grid-template-columns:190px minmax(0,830px);gap:5vw;justify-content:center;max-width:1240px;padding:55px 4% 85px}
aside{position:sticky;top:40px;align-self:start}
aside a{display:block;margin:.65em 0;text-decoration:none}
aside a:hover{text-decoration:underline}
article{font-size:16px;line-height:1.65;min-width:0;overflow-wrap:anywhere}
article p,article li{margin:1em 0}
h1{font-size:clamp(36px,4vw,55px);letter-spacing:-.045em;line-height:1.06;margin-bottom:.6em}
h2{font:normal clamp(27px,3vw,36px)/1.13 var(--type);letter-spacing:-.035em;padding-top:28px;border-top:1px solid var(--edge);margin-top:42px;scroll-margin-top:10px}
h3{font-size:20px;margin:2em 0 .7em;line-height:1.4}
article a{color:var(--wine);text-decoration-thickness:1px}
article img{display:block;width:100%;border:1px solid var(--edge);border-radius:10px;margin:24px 0}
.data{width:100%;overflow:auto;margin:24px 0}
table{border-collapse:collapse;width:100%;font-size:14px;line-height:1.45;font-variant-numeric:tabular-nums}
th,td{padding:12px 10px;border-bottom:1px solid var(--edge);text-align:left;min-width:94px;overflow-wrap:normal}
th:first-child,td:first-child{min-width:130px}
th[align=right],td[align=right]{text-align:right}
th{color:var(--wine);background:var(--pale);vertical-align:bottom}
pre{padding:20px;overflow:auto;background:#f1efeb;border-radius:7px}
code{font-size:.9em;background:#f0eeed;border-radius:4px;padding:2px 4px}
pre code{padding:0;background:none}
@media(max-width:860px){
 main{display:flex;flex-direction:column;gap:24px;padding:23px 5% 45px}
 aside{position:static;display:flex;gap:8px 13px;flex-wrap:wrap;font-size:13px}
 aside .kicker{width:100%;margin:0}
 aside a{display:inline;margin:0;text-decoration:underline}
 article{font-size:15px}
}
@media print{nav,aside,header{display:none}main{display:block;padding:0}article{font-size:11pt}table{font-size:9pt}article img{max-height:85vh;object-fit:contain}tr,article img{break-inside:avoid}h2,h3{break-after:avoid}}
</style>
</head>
<body>
<header><div class="mark">Aster <span>/</span> <small>Atelier</small></div>
<nav aria-label="Material del estudio"><a href="Comparar.html">Silueta</a><a href="Cortes.html">Cortes</a><a href="LIMITES.md">Fuente ↗</a></nav></header>
<main><aside aria-label="Índice"><p class="kicker">En este informe</p>${outline}</aside>
<article>${body}</article></main>
</body>
</html>
`;
const out = resolve(dir, 'Informe.html');
if (process.argv.includes('--check')) assert.equal(readFileSync(out, 'utf8'), html);
else writeFileSync(out, html);
