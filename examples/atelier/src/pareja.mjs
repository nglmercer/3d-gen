/** Verify the binary control before exposing it in the viewer or measuring deformed edges. */
import assert from 'node:assert/strict'

const parse=b=>JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))

export function controlSkin(base,model) {
  assert.equal(model.length,base.length,'Rebuild both GLBs from the same recipe')
  const doc=parse(model)
  assert.deepEqual(doc,parse(base),'The pair must have exactly the same glTF descriptions')
  const start=28+model.readUInt32LE(12)
  const attrs=doc.meshes[0].primitives[0].attributes
  const skin=['JOINTS_0','WEIGHTS_0'].map(k=>doc.accessors[attrs[k]])
  const all=doc.bufferViews.map((view,i)=>({i,start:start+(view.byteOffset || 0),size:view.byteLength}))
  const changed=all.filter(({start:p,size})=>!base.subarray(p,p+size).equals(model.subarray(p,p+size)))
  assert.deepEqual(changed.map(v=>v.i),skin.map(a=>a.bufferView).sort((a,b)=>a-b))
  const restored=Buffer.from(model)
  for(const v of changed) base.copy(restored,v.start,v.start,v.start+v.size)
  assert(restored.equals(base),'Only JOINTS_0 and WEIGHTS_0 can change')
  // The viewer expects one dense, tightly packed VEC4 stream for each of these two attributes.
  assert.deepEqual(skin.map(a=>a.componentType),[5123,5126])
  for(const primitive of doc.meshes[0].primitives){
    assert.equal(primitive.attributes.JOINTS_0,attrs.JOINTS_0)
    assert.equal(primitive.attributes.WEIGHTS_0,attrs.WEIGHTS_0)
  }
  return skin.map((a,i)=>{
    const {start,size}=all[a.bufferView]
    assert.equal(a.type,'VEC4')
    assert(!a.byteOffset && !a.sparse && !a.normalized && !doc.bufferViews[a.bufferView].byteStride)
    assert.equal(a.count,doc.accessors[attrs.POSITION].count)
    assert.equal(size,a.count*4*(i?4:2))
    return base.subarray(start,start+size)
  })
}
