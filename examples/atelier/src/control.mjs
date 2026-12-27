/** Comprobar el par de GLB y confrontar las mismas medidas de geometría. */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { controlSkin } from './pareja.mjs'
import assert from 'node:assert/strict'

// El resumen importa este módulo para comprobar siempre los dos cuerpos.
const args = import.meta.url === pathToFileURL(process.argv[1] ?? '').href ? process.argv.slice(2) : []
assert(args.length === 0 || (args.length === 1 && ['--atelier','--lirio'].includes(args[0])),
  'Uso: node control.mjs [--atelier | --lirio]')
const root = resolve(import.meta.dirname, '..')
const file = name => readFile(resolve(root, name))
const configs = [['Atelier','Control','comprobaciones'], ['Lirio','Control-Lirio','comprobaciones/lirio']]
for (const [key, control, path] of configs) {
  if (args.length && args[0] !== '--' + key.toLowerCase()) continue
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
    assert.equal(three.limit, blender.limit, key+' rest band')
    assert(blender.rest_import_max_m < 1e-6, key+' glTF corner mapping')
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
    // Ambos usan ya el nuevo ajuste del patrón a la cadera. El control
    // anterior partía de dos mitades separadas (26–42×). Comparar con esa
    // proporción premiaría empeorar el control. Exigir también cotas físicas.
    const raw = original.blender.find(r => r.clip === 'Run' && r.frame === frame)
    assert(raw.outer_pairs + raw.lining_pairs > 0, key + ' control must reproduce the leg contact')
    assert(b.glb.stretch_max < a.glb.stretch_max, key + ' stretch vs same fitted pattern')
    assert(b.araCPU.stretch_max < 2 && b.araCPU.extra_vertical_mm < 15, key + ' adjusted hem')
    assert(b.correction_max_mm < a.correction_max_mm, key + ' runtime compensation')
  }
  for (const r of fixed.blender) {
    const pose = key + ' ' + r.clip + '@' + r.frame
    assert(r.stretch_max < 2 && r.extra_vertical_mm < 15, pose + ' hem distortion')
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
  for (const f of [10.5, 11.5, 12.5, 13.5, 19.5, 20.5, 21.5]) assert(samples.has('Run@' + f))
  for (const f of [7.5, 8.5, 9.5, 10.5, 23.5, 24.5, 25.5, 26.5]) assert(samples.has('Walk@' + f))
  assert(samples.has('Reference@0'))
  for (const {clip,frame,adjusted,glb} of layers.rows) {
    for (const result of [adjusted,glb]) {
      assert.equal(result.lining_points, 2376)
      assert(result.cord_points > 4800 && result.cord_min_mm > 0.2, key + ' ' + clip + '@' + frame + ' cord gap')
      for (const k of ['cloth_self', 'lining_self', 'cord_cloth', 'cord_lining', 'cord_glove', 'embroidery_cloth',
        'embroidery_lining', 'cloth_lining', 'cloth_stocking', 'lining_stocking', 'cloth_glove', 'lining_glove'])
        assert.equal(result[k+'_pairs'], 0, key + ' ' + clip + '@' + frame + ' ' + k)
      assert.equal(result.under_0_2mm, 0)
      assert(result.signed_radial_min_mm > 0.2 && result.min_mm > 0.2)
      for (const [k,v] of Object.entries(result))
        if (k.endsWith('_pairs')) assert.equal(v, 0, key + ' ' + clip + '@' + frame + ' ' + k)
    }
    const b = fixed.blender.find(row => row.clip === clip && row.frame === frame)
    if (b) assert(Math.abs(b.gap_min_mm - glb.min_mm) < 0.05)
  }
  console.log(key, '203 poses en Blender, 57 medidas de aristas en Three.js y 219 pruebas por modo sin cruces')
}
