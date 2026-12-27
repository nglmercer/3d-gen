/** Draw the actual face and hair primitives of both GLBs, in bind pose.
 * Usage from the repo root: node examples/atelier/diagnostico/coronilla.mjs OLD.glb NEW.glb out.png
 * Requires the uncompressed Ara export with common attributes and one unlit hair atlas.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'

const [before, after, output] = process.argv.slice(2)
assert(before && after && output, 'Expected before.glb after.glb output.png')
const cameras = [[180, 82], [151, 29], [180, 1], [0, 0]]
const size = 864
const width = cameras.length * size
const canvas = Buffer.alloc(width * size * 2 * 3, 248)

function parse(path) {
  const bytes = readFileSync(path)
  const length = bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + length))
  const views = doc.bufferViews.map(({ byteOffset = 0, byteLength }) =>
    bytes.subarray(28 + length + byteOffset, 28 + length + byteOffset + byteLength))
  function array(id) {
    const a = doc.accessors[id]
    assert(!a.byteOffset && !doc.bufferViews[a.bufferView].byteStride)
    const view = views[a.bufferView]
    const Type = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType]
    return new Type(view.buffer, view.byteOffset, view.length / Type.BYTES_PER_ELEMENT)
  }
  const primitives = doc.meshes[0].primitives
  const hair = primitives.find(p => doc.materials[p.material].name === 'Camellia hair')
  const face = primitives.find(p => doc.materials[p.material].name === 'Camellia face')
  const texture = doc.materials[hair.material].pbrMetallicRoughness.baseColorTexture.index
  const atlas = views[doc.images[doc.textures[texture].source].bufferView]
  for (const p of primitives) assert.deepEqual(p.attributes, hair.attributes)
  const attrs = hair.attributes
  return { views, doc, array, hair, face, primitives, atlas, attrs, sha256: createHash('sha256').update(bytes).digest('hex') }
}

const old = parse(before), current = parse(after)
const pin=process.argv.includes('--broche')
const spec = structuredClone(current.doc)
const position = current.attrs.POSITION
for (const k of ['min', 'max']) spec.accessors[position][k] = old.doc.accessors[position][k]
if(pin) {
  assert.deepEqual(current.doc.meshes,old.doc.meshes)
  assert.deepEqual(current.doc.materials,old.doc.materials)
  assert(current.atlas.equals(old.atlas))
  assert(current.doc.skins[0].joints.length>old.doc.skins[0].joints.length)
} else assert.deepEqual(spec, old.doc, 'Only the position bounds may change in the glTF document')
const allowed = new Set(current.array(current.hair.indices))
for (const p of current.primitives) {
  if (p !== current.hair) for (const i of current.array(p.indices)) allowed.delete(i)
}
const changed = new Set()
const tested = new Set()
for (const [key, stride] of [['POSITION', 3], ['NORMAL', 3], ['TEXCOORD_0', 2]]) {
  const id = current.attrs[key]
  tested.add(current.doc.accessors[id].bufferView)
  const a = old.array(id), b = current.array(id)
  for (let i = 0; i < a.length; i++) {
    if (Object.is(a[i], b[i])) continue
    const vertex = Math.floor(i / stride)
    assert(allowed.has(vertex) && Number.isFinite(b[i]), key + ' changed outside the hair group')
    changed.add(vertex)
  }
}
if(pin)for(const id of [current.attrs.JOINTS_0,current.attrs.WEIGHTS_0,current.doc.skins[0].inverseBindMatrices]){
  tested.add(current.doc.accessors[id].bufferView)
}
for (const [i, view] of current.views.slice(0,old.views.length).entries()) {
  if (!tested.has(i)) assert(view.equals(old.views[i]), 'Unexpected change in buffer view ' + i)
}
assert(changed.size > 0)
console.log(JSON.stringify({ before: old.sha256, after: current.sha256, changedHairVertices: changed.size,
  otherVerticesChanged: 0, unchangedViews: old.views.length - tested.size, cameras }, null, 2))

// Orthographic projection with a depth buffer. All views use the same 34 cm frame.
const { data: texels, info } = await sharp(current.atlas).removeAlpha().raw().toBuffer({ resolveWithObject: true })
assert.equal(info.channels, 3)
for (const [row, model] of [old, current].entries()) {
  const p = model.array(position), uv = model.array(model.attrs.TEXCOORD_0)
  const groups = [model.array(model.face.indices), model.array(model.hair.indices)]
  for (const [column, [yaw, elevation]] of cameras.entries()) {
    const rad = Math.PI / 180
    const s = Math.sin(yaw * rad), c = Math.cos(yaw * rad)
    const h = Math.sin(elevation * rad), g = Math.cos(elevation * rad)
    const zBuffer = new Float32Array(size * size).fill(-Infinity)
    const projected = new Float32Array(p.length)
    for (let k = 0; k < p.length; k += 3) {
      const x = p[k], y = p[k+1] - 1.535, z = p[k+2] - .033, depth = s*x + c*z
      projected[k] = size * (.50 + (c*x - s*z) / .34)
      projected[k+1] = size * (.50 + (h*depth - g*y) / .34)
      projected[k+2] = h*y + g*depth
    }
    for (const indices of groups) for (let f = 0; f < indices.length; f += 3) {
      const a = indices[f], b = indices[f+1], d = indices[f+2]
      const x = projected[3*a], y = projected[3*a+1]
      const u = projected[3*b], v = projected[3*b+1]
      const q = projected[3*d], r = projected[3*d+1]
      const det = (u-x)*(r-y) - (q-x)*(v-y)
      if (Math.abs(det) < 1e-8) continue
      const x0 = Math.max(0, Math.ceil(Math.min(x,u,q))), x1 = Math.min(size-1, Math.max(x,u,q))
      const y0 = Math.max(0, Math.ceil(Math.min(y,v,r))), y1 = Math.min(size-1, Math.max(y,v,r))
      for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
        const l = ((px-x)*(r-y) - (py-y)*(q-x))/det
        const k = ((py-y)*(u-x) - (px-x)*(v-y))/det
        const m = 1-k-l
        if (m < 0 || k < 0 || l < 0) continue
        const depth = projected[3*a+2]*m + projected[3*b+2]*l + projected[3*d+2]*k
        const i = py*size + px
        if (depth <= zBuffer[i]) continue
        zBuffer[i] = depth
        const tx = Math.floor(info.width*(m*uv[a*2] + l*uv[b*2] + k*uv[d*2]))
        const ty = Math.floor(info.height*(m*uv[a*2+1] + l*uv[b*2+1] + k*uv[d*2+1]))
        const dest = ((py + row*size)*width + column*size + px)*3
        for (let j = 0; j < 3; j++) canvas[dest+j] = texels[(ty*info.width + tx)*3 + j]
      }
    }
  }
}
await sharp(canvas, { raw: { width, height: size * 2, channels: 3 } }).resize(width/2).png().toFile(output)
