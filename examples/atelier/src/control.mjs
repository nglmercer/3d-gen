/** Comprobar el par de GLB y confrontar las mismas medidas de geometría. */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { controlSkin } from './pareja.mjs'
import assert from 'node:assert/strict'

const root = resolve(import.meta.dirname, '..')
const file = name => readFile(resolve(root, name))
const configs = [['Atelier','Control','comprobaciones'], ['Lirio','Control-Lirio','comprobaciones/lirio']]
for (const [key, control, path] of configs) {
  if (process.argv.includes('--lirio') && key !== 'Lirio') continue
  if (process.argv.includes('--atelier') && key !== 'Atelier') continue
  const base = await file('comprobaciones/' + control + '.glb')
  const model = await file('modelo/' + key + '.glb')
  controlSkin(base, model)
  const doc = JSON.parse(model.subarray(20, 20 + model.readUInt32LE(12)))
  assert.deepEqual(doc.animations.map(a => a.name).sort(), ['Idle','Reference','Run','Walk','Wave'])
  assert.equal(doc.skins[0].joints.length, 89)
  assert.equal(doc.meshes[0].primitives[0].targets.length, 34)
  const reports = async name => JSON.parse(await file(path + '/' + name + '.json'))
  const load = async suffix => {
    const blender = await reports('falda-' + suffix)
    const three = await reports('motores-' + suffix)
    const bytes = suffix==='antes' ? base : model
    assert.equal(blender.sha256, createHash('sha256').update(bytes).digest('hex'), 'Rebuild Blender '+key+' '+suffix)
    assert.equal(three.sha256, blender.sha256, 'Rebuild Three '+key+' '+suffix)
    assert.equal(three.edges, blender.edges)
    assert(three.edges > 25000)
    assert(Math.abs(three.limit - blender.limit) < 1e-6)
    assert.equal(blender.rows.length, 203)
    assert.equal(three.rows.length, 57)
    for (const [clip, total] of Object.entries({Idle:97, Walk:33, Run:23, Wave:49})) {
      const frames = blender.rows.filter(r => r.clip === clip).map(r => r.frame)
      const expected = Array.from({length: total}, (_, i) => i)
      if (clip === 'Walk') expected.push(32.25)
      assert.deepEqual(frames, expected)
      if (['Walk','Run'].includes(clip))
        assert.deepEqual(three.rows.filter(r => r.clip === clip).map(r => r.frame), frames)
    }
    for (const r of three.rows) {
      const b = blender.rows.find(v => v.clip === r.clip && v.frame === r.frame)
      assert.ok(Math.abs(b.stretch_max - r.glb.stretch_max) < 0.005)
      assert.ok(Math.abs(b.extra_vertical_mm - r.glb.extra_vertical_mm) < 0.1)
    }
    return { blender: blender.rows, three: three.rows }
  }
  const original = await load('antes'), fixed = await load('despues')
  for (const frame of [12,21]) {
    const sample = report => report.three.find(r => r.clip === 'Run' && r.frame === frame)
    const a = sample(original), b = sample(fixed)
    console.log(key, a.time + 's', a.glb.stretch_max, '→', b.glb.stretch_max, 'Ara', a.araCPU.stretch_max, '→', b.araCPU.stretch_max)
    assert(b.glb.stretch_max < a.glb.stretch_max * .15)
    assert(b.araCPU.stretch_max < 2.5)
  }
  for (const r of fixed.blender) {
    const pose = key + ' ' + r.clip + '@' + r.frame
    assert(r.stretch_max < 2.5 && r.extra_vertical_mm < 45, pose + ' hem distortion')
    assert.equal(r.outer_pairs + r.lining_pairs + r.cloth_lining_pairs + r.glove_pairs, 0, pose + ' contact')
    assert(r.gap_min_mm > 0.2)
  }
  const layers = await reports('capas')
  assert.equal(layers.sha256, createHash('sha256').update(model).digest('hex'), 'Rebuild layers '+key)
  assert(layers.rays_per_pose >= 180)
  assert.equal(layers.rows.length, 219)
  const samples = new Set(layers.rows.map(r => r.clip + '@' + r.frame))
  assert.equal(samples.size, 219)
  for (const r of fixed.blender) assert(samples.has(r.clip + '@' + r.frame))
  for (const f of [11.5, 12.5, 20.5, 21.5]) assert(samples.has('Run@' + f))
  assert(samples.has('Reference@0'))
  for (const {clip,frame,adjusted,glb} of layers.rows) {
    for (const result of [adjusted,glb]) {
      assert.equal(result.lining_points, 2376)
      assert(result.signed_radial_min_mm > 0.2 && result.min_mm > 0.2)
      for (const [k,v] of Object.entries(result))
        if (k.endsWith('_pairs')) assert.equal(v, 0, key + ' ' + clip + '@' + frame + ' ' + k)
    }
    const b = fixed.blender.find(row => row.clip === clip && row.frame === frame)
    if (b) assert(Math.abs(b.gap_min_mm - glb.min_mm) < 0.05)
  }
  console.log(key, '203 poses en Blender, 57 medidas de aristas en Three.js y 219 pruebas por modo sin cruces')
}
