// Track the change in the whole outline, preserving all limbs and the original aspect ratios.
// Read the first example from git to avoid duplicating its large board in the working tree.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { board, measure, plans, views, agreement } from './siluetas.mjs';

const base = 'a7d6edf2c7ecfa340683d06983bd8c280ac10718';
const here = import.meta.dirname;
const origin = resolve('out/aster-v1.png');
const [drawing, previous, model, study] = await Promise.all([
  board('../referencias/Aster.png'), board(origin), board('../modelo/cuatro-vistas.png'),
  board(resolve(process.argv[2] || 'out/aster-cameras.png')),
]);
assert.deepEqual([previous.w, previous.h, model.w, model.h], [1893, 1160, 1893, 1160]);
assert.deepEqual([study.w, study.h], [4307, 812]); // 13 panels, 0.408 of the view height apiece

const reference = {views: Object.fromEntries(views.map((v, j) => [v, measure(drawing, plans[0][j])]))};
function compare(image) {
  // Original hand positions cover the belt. Only use the panel boundary, crown, sole and centroid.
  const panels = views.map((v, j) => {
    const {bounds, axis, hem} = plans[1][j];
    return [v, measure(image, {bounds, axis, hem})];
  });
  return agreement([drawing,image], [reference,{views: Object.fromEntries(panels)}]);
}
const before = compare(previous), current = compare(model);
const checks = JSON.parse(readFileSync(resolve(here,'medidas.json')));
assert.deepEqual(current, checks.iou);
assert.equal(checks.boards[1].sha256, model.sha256);
const angles = [22,24,26,28,30,32,34,36,37,38,40,42,44];
const x = i => Math.round(i * study.w / angles.length);
const sweep = angles.map((angle, i) => {
  const candidate = measure(study, {bounds:[x(i),x(i+1)], axis:x(i+.5), hem:[382,403]});
  const targets = [reference, {views: {tresCuartos: candidate}}];
  return {angle, ...agreement([drawing,study],targets,['tresCuartos']).tresCuartos};
});
const delta = Object.fromEntries(views.map(v=>[v, +(current[v].full-before[v].full).toFixed(5)]));
const result = {
  source: drawing.sha256,
  baseline: {revision:base, sha256:previous.sha256, iou:before},
  current: {sha256:model.sha256, iou:current}, delta,
  camera: {chosen:37, span:1.79, centre:.84, height:812, sha256:study.sha256, sweep},
};
console.table(views.map(v=>({view:v,before:before[v].full,current:current[v].full,delta:delta[v]})));
console.table(sweep);
const output = resolve(here, 'registro.json');
if (process.argv.includes('--check')) assert.deepEqual(JSON.parse(readFileSync(output)), result);
else writeFileSync(output, JSON.stringify(result,null,2)+'\n');
