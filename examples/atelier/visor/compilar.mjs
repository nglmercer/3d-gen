// Construye la vista independiente. Al abrir Ver.html no se conecta a Ara ni a un CDN.
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {deflateSync} from 'node:zlib'
import {buildMotion,openModel} from '../src/dinamica.mjs'
import {controlSkin} from '../src/pareja.mjs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const base=dirname(fileURLToPath(import.meta.url))
const root=resolve(base,'..')
const require=createRequire(import.meta.url)
const paths=[base]
const {build}=require(require.resolve('esbuild',{paths}))
const three=resolve(dirname(require.resolve('three',{paths})),'..')
const license=await readFile(join(three,'LICENSE'),'utf8')
const original=await readFile(join(root,'modelo/Atelier.glb'))
const ara=resolve(root,'../..')
const notice=await readFile(join(ara,'LICENSE'),'utf8')
const metadata=JSON.parse(await readFile(join(root,'modelo/Atelier.ara-cloth.json'),'utf8'))
if(metadata.sha256!==createHash('sha256').update(original).digest('hex')) throw Error('El GLB ha cambiado. Vuelve a generar el modelo con src/ara.mts.')
const {glb,groups}=await buildMotion(original)
for(const {name,pivot} of groups)metadata.rig.bones.push({name,head:pivot})
// Only the control's two skin attributes travel alongside the corrected GLB.
const reference=await readFile(join(root,'comprobaciones/Control.glb')).catch(e=>{
  if(e.code==='ENOENT')return null
  throw e
})
if(reference) {
  const [joints,weights]=controlSkin(reference,original).map(b=>Buffer.from(b))
  // Keep every new secondary joint identical on both sides of the skirt A/B.
  const {data}=openModel(glb)
  for(const {vertices} of groups)for(const [v] of vertices){
    for(let k=4*v;k<4*v+4;k++){
      joints.writeUInt16LE(data.skinIndex[k],2*k)
      weights.writeFloatLE(data.skinWeight[k],4*k)
    }
  }
  const packed=b=>deflateSync(b,{level:9}).toString('base64')
  metadata.control={joints:packed(joints),weights:packed(weights)}
}
const cloth=JSON.stringify(metadata)
const info=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)))
const {outputFiles}=await build({
  entryPoints:[join(base,'modelo.js')],nodePaths:[resolve(three,'..')],bundle:true,
  alias:{'ara-skirt-legs':join(ara,'src/three/skirt-legs.ts')},
  plugins:[{name:'three-unico',setup(build){
    build.onResolve({filter:/^three$/},()=>({path:join(three,'build/three.module.js')}))
  }}],
  // Keep this IIFE identical inside the TypeScript repository and in the external kit.
  tsconfigRaw:{compilerOptions:{alwaysStrict:true}},
  write:false,target:'es2022',platform:'browser',format:'iife',minify:true,charset:'utf8'
})
const bundle='/*! '+license+'\n'+notice+' */\n'+outputFiles[0].text
const css=await readFile(join(base,'estilo.css'),'utf8')
// The registration has one uniform scale per view, with no adjustment by body region.
const {boards:[study,render]}=JSON.parse(await readFile(join(root,'diagnostico/medidas.json'),'utf8'))
const alignment=['frente','tresCuartos','perfil','espalda'].map((key,i)=>{
  const source=study.views[key], target=render.views[key]
  const panelCenter = (i+.5)*render.width/4
  const axis = source.axis - (target.axis-panelCenter)*source.H/target.H
  return {angle:[0,37,90,180][i],bounds:source.bounds,axis,crown:source.first,
          height:1.79*target.H/render.height,top:.84+1.79*(.5-target.first/render.height),pixels:source.H}
})
const html=(await readFile(join(base,'plantilla.html'),'utf8'))
  .replace('__ALIGNMENT__',JSON.stringify(alignment))
  .replace('__STYLE__',()=>css)
  .replace('__MOTION__',JSON.stringify(groups.map(g=>({name:g.name,axis:g.localAxis.toArray(),
    lower:g.minAngle??-.12*g.maxAngle,upper:g.maxAngle}))))
  .replace('__MORPHS__',info.meshes[0].extras.targetNames.length)
  .replace('__BONES__',info.skins[0].joints.length)
  .replace('__CLIPS__',info.animations.length)
  .replace('__CLOTH__',()=>cloth.replace(/</g,'\\u003c'))
  .replace('__GLB__',()=>glb.toString('base64'))
  .replace('__BUNDLE__',()=>bundle.replace(/<\/script/ig,'<\\/script'))
await writeFile(join(root,'Ver.html'),html)
console.log('Ver.html',Buffer.byteLength(html),'bytes')
