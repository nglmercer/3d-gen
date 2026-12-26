/** Regressions for the supplied Camelia recipe, exported from examples/atelier/src/ara.mts. */
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const project=resolve(import.meta.dirname,'..')
const file=name=>readFile(resolve(project,name))
const parse=b=>JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))
const base=await file('comprobaciones/Control.glb')
const model=await file('modelo/Atelier.glb')
const doc=parse(model)

assert.equal(model.length,base.length)
assert.deepEqual(doc,parse(base),'The pair must have exactly the same glTF descriptions')
const start=28+model.readUInt32LE(12)
const attrs=doc.meshes[0].primitives[0].attributes
const skin=['JOINTS_0','WEIGHTS_0'].map(k=>doc.accessors[attrs[k]].bufferView)
const all=doc.bufferViews.map((view,i)=>({i,start:start+(view.byteOffset || 0),size:view.byteLength}))
const changed=all.filter(({start:p,size})=>!base.subarray(p,p+size).equals(model.subarray(p,p+size)))
assert.deepEqual(changed.map(v=>v.i),skin)
const restored=Buffer.from(model)
for(const v of changed)base.copy(restored,v.start,v.start,v.start+v.size)
assert(restored.equals(base),'Only JOINTS_0 and WEIGHTS_0 can change')
console.log('GLB pair differs only in joint indices and weights')

const reports=async name=>JSON.parse(await file('comprobaciones/'+name+'.json'))
const load=async suffix=>{
  const blender=await reports('falda-'+suffix)
  const three=await reports('motores-'+suffix)
  assert.equal(three.edges,blender.edges)
  assert.equal(three.edges,28363)
  assert.equal(blender.rows.length,202)
  assert.equal(three.rows.length,56)
  const n={Idle:97,Walk:33,Run:23,Wave:49}
  for (const [clip,total] of Object.entries(n)) {
    const frames=blender.rows.filter(r=>r.clip===clip).map(r=>r.frame)
    assert.deepEqual(frames, Array.from({length:total},(_,i)=>i))
    if (['Walk','Run'].includes(clip))
      assert.deepEqual(three.rows.filter(r=>r.clip===clip).map(r=>r.frame),frames)
  }
  for(const r of three.rows){
    const b=blender.rows.find(v=>v.clip===r.clip && v.frame===r.frame)
    assert.ok(Math.abs(b.stretch_max-r.glb.stretch_max)<0.005)
    assert.ok(Math.abs(b.extra_vertical_mm-r.glb.extra_vertical_mm)<0.1)
  }
  return {blender:blender.rows,three:three.rows}
}
const original=await load('antes'),fixed=await load('despues')
for (const frame of [12,21]) {
  const sample=report=>report.three.find(r=>r.clip==='Run'&&r.frame===frame)
  const a=sample(original),b=sample(fixed)
  console.log(a.time+'s',a.glb.stretch_max,'→',b.glb.stretch_max,'with Ara',a.araCPU.stretch_max,'→',b.araCPU.stretch_max)
  assert(b.glb.stretch_max<a.glb.stretch_max*.15)
  assert(b.araCPU.stretch_max<b.glb.stretch_max)
}
for(const r of fixed.blender) {
  assert(r.stretch_max<2.5 && r.extra_vertical_mm<45, r.clip+' '+r.frame+' hem distortion')
  assert.equal(r.outer_pairs+r.lining_pairs,0,r.clip+' '+r.frame+' leg intersection')
}
console.log('Passed all 202 sampled Blender poses and 56 Three.js poses per model')
const layers=(await reports('capas')).rows
assert.deepEqual(layers.map(r=>r.frame),Array.from({length:23},(_,i)=>i))
for (const {frame,adjusted,full} of layers) {
  assert.equal(adjusted.cloth_stocking_pairs+adjusted.lining_stocking_pairs,0,'Ara contact at frame '+frame)
  assert.equal(adjusted.lining_points,2376)
  if ([12,21].includes(frame)) {
    assert(adjusted.under_0_2mm<full.under_0_2mm/2)
    console.log('Run',frame,'lining points within 0.2 mm',full.under_0_2mm,'→',adjusted.under_0_2mm)
  }
}
