/** node --import tsx examples/atelier/diagnostico/comprobar-inercia.mjs
 * Reconstruir en RAM los GLB de control de inercia.py con las curvas del visor.
 */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { hemStudy } from '../visor/ensayo.js'

const home=resolve(import.meta.dirname,'..')
const require=createRequire(resolve(home,'visor/package.json'))
const THREE=await import(pathToFileURL(resolve(require.resolve('three'),'../three.module.js')).href)
const { GLTFLoader }=await import(pathToFileURL(require.resolve('three/addons/loaders/GLTFLoader.js')).href)
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')

async function test(name){
  const bytes=await readFile(resolve(home,'modelo',name+'.glb'))
  const record=JSON.parse(await readFile(resolve(home,'diagnostico','inercia-'+name+'.json'),'utf8'))
  assert.equal(hash(bytes),record.sha256.original)
  const loader=new GLTFLoader()
  loader.register(parser=>({
    name:'materiales_de_ensayo',
    loadMaterial:async i=>{
      const m=new THREE.MeshBasicMaterial()
      m.name=parser.json.materials[i].name
      return m
    }
  }))
  const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  let dress
  gltf.scene.traverse(o=>{if(o.isSkinnedMesh && o.material.name==='Dress')dress=o})
  assert(dress)
  const study=hemStudy(THREE,dress.skeleton)
  const doc=gltf.parser.json
  const start=28+bytes.readUInt32LE(12)
  for(const [mode,expected] of [['instant','instantaneo'],['fixed','fijo']]){
    const control=Buffer.from(bytes)
    let replaced=0
    for(const anim of doc.animations){
      const source=gltf.animations.find(clip=>clip.name===anim.name)
      assert.equal(study.clip(source,'baked'),source)
      const variant=study.clip(source,mode)
      assert.equal(variant.duration,source.duration)
      assert.equal(variant.tracks.length,source.tracks.length)
      let slots=0
      for(const [i,track] of variant.tracks.entries()){
        const staff=source.tracks[i]
        if(!/^Hem\d\d\.quaternion$/.test(track.name)){
          assert.equal(track,staff)
          continue
        }
        assert.equal(track.name,staff.name)
        assert.deepEqual(track.times,staff.times)
        assert.equal(track.getInterpolation(),staff.getInterpolation())
        const channel=anim.channels.find(c=>c.target.path==='rotation'&&doc.nodes[c.target.node].name+'.quaternion'===track.name)
        const accessor=doc.accessors[anim.samplers[channel.sampler].output]
        const view=doc.bufferViews[accessor.bufferView]
        assert.equal(view.byteLength,track.values.byteLength)
        const offset=start+(view.byteOffset||0)+(accessor.byteOffset||0)
        const original=Buffer.from(staff.values.buffer,staff.values.byteOffset,staff.values.byteLength)
        assert(bytes.subarray(offset,offset+view.byteLength).equals(original),track.name)
        Buffer.from(track.values.buffer,track.values.byteOffset,track.values.byteLength).copy(control,offset)
        slots++
      }
      assert.equal(slots,16)
      replaced+=slots
    }
    assert.equal(replaced,record.pistas_reemplazables)
    assert.equal(hash(control),record.sha256[expected],name+' '+mode)
    console.log(name,mode,replaced,'pistas del bajo, GLB idéntico al control independiente')
  }
}
for(const name of ['Atelier','Lirio'])await test(name)
