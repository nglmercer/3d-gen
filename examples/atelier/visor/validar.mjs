/** Inspecciona el GLB guardado en disco con el validador de Khronos. */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = dirname(fileURLToPath(import.meta.url))
const root = resolve(source, '..')
const req = createRequire(import.meta.url)
const validator = req(req.resolve('gltf-validator', {paths: [source]}))
const files = process.argv.slice(2)
const folder = resolve(root,'comprobaciones')
await mkdir(folder,{recursive:true})
for (const file of files.length ? files : ['Atelier.glb'].map(key=>resolve(root,'modelo',key))) {
  const data = await readFile(file)
  const model = JSON.parse(data.subarray(20,20+data.readUInt32LE(12)))
  const report = await validator.validateBytes(new Uint8Array(data.buffer,data.byteOffset,data.byteLength),
    {uri:basename(file),maxIssues:512})
  report.sha256 = createHash('sha256').update(data).digest('hex')
  const {numErrors,numWarnings}=report.issues
  console.log(basename(file),model.meshes[0].primitives.reduce((n,p)=>n+model.accessors[p.indices].count/3,0),'triángulos',
      model.skins?.[0].joints.length,'huesos', model.meshes[0].extras?.targetNames?.length,'formas',
      model.animations?.length,'clips',numErrors,'errores',numWarnings,'avisos')
  await writeFile(resolve(folder,basename(file)+'.validation.json'),JSON.stringify(report,null,2)+'\n')
  if (report.issues.truncated) throw new Error('Informe incompleto en '+basename(file))
  if (numErrors || report.issues.messages.some(m=>m.code==='ACCESSOR_JOINTS_USED_ZERO_WEIGHT')) process.exitCode=1
}
