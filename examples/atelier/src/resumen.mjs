/** Check the correspondence between exported files and the independent reports, offline.
 * Run after check.sh, image studies, sleeve tests and visor/validar.mjs.
 */
import './control.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const file = key => readFileSync(resolve(root,key));
const json = key => JSON.parse(file(key + '.json'));
const report = key => json('diagnostico/'+key);
const sha = key => createHash('sha256').update(file(key)).digest('hex');
const number = (x, digits=2) => x.toFixed(digits).replace('.',',');
const minimum = (rows, key) => Math.min(...rows.map(row=>row[key]));
const maximum = (rows, key) => Math.max(...rows.map(row=>row[key]));
const contacts = rows => rows.filter(row=>Object.entries(row).some(([k,n])=>k.endsWith('_pairs')&&n>0)).length;
const round = x => +x.toFixed(5);
const profiles = [['Atelier','Control','comprobaciones/'],['Lirio','Control-Lirio','comprobaciones/lirio/']];
const pack = report('paquete');
assert.equal(pack.sha256,sha('pack/Aster.ara-pack.json'));
assert.equal(report('controles').packSHA256,pack.sha256);
assert.equal(report('controles').recipeSHA256,sha('modelo/Atelier.params.json'));
const images = report('registro');
const scores = report('medidas');
assert.equal(images.source,sha('referencias/Aster.png'));
assert.equal(images.current.sha256,sha('modelo/cuatro-vistas.png'));
assert.deepEqual(images.current.iou,scores.iou);
assert.deepEqual(scores.boards.map(x=>x.sha256),[images.source,images.current.sha256]);
assert.equal(images.camera.chosen,37);
assert.equal(images.camera.sweep.length,13);
for (const [k,row] of Object.entries(images.current.iou)) {
  assert(row.full > images.baseline.iou[k].full);
  for (const [name,err] of Object.entries(scores.relativeWidthsAndLevelPoints[k])) {
    assert(Math.abs(err)<(name.includes('FromTop')?2:10),k+' '+name);
  }
}
const main = sha('modelo/Atelier.glb');
const pattern = report('patron');
assert.equal(pattern.sha256['modelo/Atelier.glb'],main);
for (const [path, expected] of Object.entries(pattern.sha256)) {
  if (existsSync(resolve(root,path))) assert.equal(sha(path),expected,path);
}
const seams = report('costuras');
assert.equal(seams.source,pattern.sha256['pack/origen/uniforme.obj']);
assert.equal(seams.groups,sha('src/costuras.json'));
assert.equal(seams.pairsExcluded,0);
assert.equal(seams.probeDetected,true);
assert.deepEqual(seams.beforeFitting.map(r=>r.shell+'/'+r.lining).sort(),['02/02','02/13','13/02','13/13']);
assert(seams.beforeFitting.every(row=>row.pairs===0 && row.nearestVertexToShellMm>.2));
assert.equal(pattern.cortes_falda_enagua.length,4);
for (const cut of pattern.cortes_falda_enagua) {
  assert.deepEqual(cut.cruces,[0,0,0,0,0]);
  assert(cut.separacion_mm.every(mm=>mm>.2));
}
for (const k of ['materiales','manga','trayectoria']) assert.equal(report(k).sha256,main,k);
for (const k of ['capeLeft','capeRight','sleeveLeft','sleeveRight','skirt']) {
  const p = report('materiales').panels[k];
  assert.equal(p.zeroUVArea,0,k);
  assert.equal(p.maxVerticalRangeAtSameUVMm,0,k);
}
const repaint = report('pintura');
assert.equal(repaint.source,pack.sha256);
assert.equal(repaint.unchangedPixels,2048*2048);
assert.notEqual(repaint.originalRgb,repaint.editedRgb);
const marks = report('marcas');
assert.equal(marks.input,main);
assert.deepEqual(marks.settings.angles,[0,37,90,180]);
assert.equal(marks.checks.targets.length,34);
assert(marks.checks.unlit);
assert.deepEqual(marks.stamps.map(x=>x.panel),[82,163]);
for (const player of [marks.players.three,marks.players.blender]) {
  assert.deepEqual(player.views.map(r=>r.angle),marks.settings.angles);
  assert(player.views.every(r=>r.outside===0));
  assert(player.lights.maxDressDelta<=2 && player.lights.pixelsChangingOutsideDress>0);
}
const trajectories=report('trayectoria').rows;
assert.equal(trajectories.length,8);
assert(trajectories.every(r=>r.glbMaxVsDirectMm===0 && r.araMaxVsDirectMm===0));

function inspect(path, key) {
  const digest = sha(path);
  const validation = json('comprobaciones/'+key+'.glb.validation');
  assert.equal(validation.sha256,digest,key+' validation');
  assert.equal(validation.issues.numErrors,0);
  assert(!validation.issues.truncated);
  const warnings = [...new Set(validation.issues.messages.filter(m=>m.severity===1).map(m=>m.code))];
  return { sha256:digest, bytes:file(path).length, warnings:validation.issues.numWarnings, codes:warnings };
}

const models = {};
for (const [name,control,dir] of profiles) {
  const info = inspect('modelo/'+name+'.glb',name);
  const base = inspect('comprobaciones/'+control+'.glb',control);
  const bin = file('modelo/'+name+'.glb');
  const doc = JSON.parse(bin.subarray(20,20+bin.readUInt32LE(12)));
  const art = repaint.models[name];
  assert.equal(art.rgb,repaint.editedRgb);
  assert.equal(art.cut,json('modelo/'+name+'.params').animeHair);
  assert.equal(art.joints,doc.skins[0].joints.length);
  assert.equal(art.shapes,doc.meshes[0].extras.targetNames.length);
  assert.deepEqual(art.clips,doc.animations.map(a=>a.name));
  assert.equal(art.unchangedViews,doc.bufferViews.length-1);
  assert.equal(art.triangles,doc.meshes[0].primitives.reduce((sum,p)=>sum+doc.accessors[p.indices].count/3,0));
  assert.equal(info.sha256,json('modelo/'+name+'.ara-cloth').sha256);
  const cases = key => json(dir+key);
  const co = cases('falda-antes'), ok = cases('falda-despues');
  const layers = cases('capas');
  const three = cases('motores-despues');
  const cape = report('capa')[name];
  const sleeve = report('manga-'+name+'-completo');
  const bare = report('manga-'+name+'-control');
  assert.equal(sleeve.entrega.sha256,info.sha256);
  assert.equal(cape.sha256,info.sha256);
  assert.equal(cape.rows.length,205);
  for (const [k, n] of Object.entries(cape.peak_pairs)) assert.equal(n,0,name+' '+k);
  const sides = src => Object.values(src.animaciones).flatMap(x=>[x.Left,x.Right]);
  const uncovered = src => sides(src).reduce((a,x)=>a+x.piel_visible,0);
  const volume = src => round(100*src.wave_060.volumen);
  assert(uncovered(bare)>0);
  assert.equal(uncovered(sleeve),0);
  assert.equal(sleeve.rayos_totales,bare.rayos_totales);
  assert(sides(sleeve).every(r=>r.sin_tela===0));
  assert(volume(sleeve)>volume(bare));
  const modes = {};
  for (const key of ['glb','adjusted']) {
    const values = layers.rows.map(x=>x[key]);
    assert.equal(contacts(values),0);
    modes[key]={ samples:values.length, crossed:contacts(values), gapMm:minimum(values,'min_mm'),
      radialMm:minimum(values,'signed_radial_min_mm'), nearestStockingMm:minimum(values,'stocking_min_mm') };
  }
  const peaks = [12,21].map(frame=>{
    const select = rows => rows.find(x=>x.frame===frame && x.clip==='Run');
    return {time:frame/30, stretchBefore:select(co.rows).stretch_max, stretchAfter:select(ok.rows).stretch_max,
      verticalBeforeMm:select(co.rows).extra_vertical_mm, verticalAfterMm:select(ok.rows).extra_vertical_mm,
      ara:select(three.rows).araCPU.stretch_max};
  });
  const fullCorrection = layers.rows.filter(row=>row.full)
    .map(row=>({clip:row.clip,frame:row.frame,intersectingPairs:row.full.cloth_lining_pairs}));
  assert.deepEqual(fullCorrection.map(x=>x.frame),[12,21]);
  assert(fullCorrection.every(x=>x.clip==='Run' && x.intersectingPairs>0));
  models[name] = {release:info, control:base, fullCorrection, blender:{samples:ok.rows.length, edges:ok.edges, initialCrossed:contacts(co.rows),
    finalCrossed:contacts(ok.rows), maxStretch:maximum(ok.rows,'stretch_max'), peaks},
    three:{version:three.three, samples:three.rows.length, maxCorrectionMm:maximum(three.rows,'correction_max_mm')},
    layers:modes, shoulders:{samples:cape.rows.length, coverageRays:sleeve.rayos_totales,
      exposedBefore:uncovered(bare), exposedAfter:uncovered(sleeve), elbowBeforePct:volume(bare),
      elbowAfterPct:volume(sleeve), minElbowPct:round(100*Math.min(...sides(sleeve).map(s=>s.volumen[0])))}};
}
const results={pack:pack.sha256, reference:images.source, overlap:images.current.iou,
  beforeFit:seams.beforeFitting,
  painting:{views:marks.settings.angles, outsideThree:marks.players.three.views.map(r=>r.outside),
    outsideBlender:marks.players.blender.views.map(r=>r.outside),
    colourDelta:marks.baseColorDelta,flatColourDelta:marks.flatDelta}, models};
const dest=resolve(root,'comprobaciones/resumen.json');
const text=JSON.stringify(results,null,2)+'\n';
if (process.argv.includes('--check')) assert.equal(readFileSync(dest,'utf8'),text);
else writeFileSync(dest,text);
for (const [key, data] of Object.entries(models))
  console.log(key, data.release.sha256, data.layers.glb.samples,'poses por modo, distancia al forro ≥',
    number(Math.min(...Object.values(data.layers).map(x=>x.gapMm)),3),'mm');
console.log('Los dos GLB, sus controles, el patrón y las mediciones corresponden a la misma entrega.');
