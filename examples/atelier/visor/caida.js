import * as THREE from 'three'
import {SkirtLegs} from 'ara-skirt-legs'

async function unpack(base64) {
  const packed=Uint8Array.fromBase64 ? Uint8Array.fromBase64(base64) : Uint8Array.from(atob(base64), c=>c.charCodeAt(0))
  const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Response(stream).arrayBuffer()
}

// Cada versión conserva sus propias influencias y los datos del shader asociados.
// Las posiciones, UV, normales, texturas, índices, cámara, esqueleto y acciones son comunes.
export async function materialesDeAra(dress,materials) {
  const json=document.querySelector('#cloth')
  const {control,hang:encoded,...data}=JSON.parse(json.textContent)
  json.remove()
  const hang=new Float32Array(await unpack(encoded))
  const g=dress.geometry
  if(hang.length!==g.attributes.position.count || dress.skeleton.bones.some((b,i)=>data.rig.bones[i].name!==b.name)) {
    throw Error('El orden de la malla o de los huesos cambió al importar la prenda.')
  }
  function variant(geometry,sharedHem) {
    const a=geometry.attributes
    const player=SkirtLegs.for({
      ...data,mesh:{
        materials:[{sharedHem}],
        hang,positions:a.position.array,joints:a.skinIndex.array,weights:a.skinWeight.array,
        groups:[{material:0,indices:geometry.index.array}]
      }
    })
    if(!player)throw Error('Faltan medidas de la falda de Ara.')
    const adjusted=new Map()
    for(const material of materials){
      const enhanced=material.clone()
      player.dress(geometry,hang,[enhanced])
      adjusted.set(material,enhanced)
    }
    return {geometry,adjusted,player}
  }

  const variants={}
  if(control) {
    const joints=new Uint16Array(await unpack(control.joints))
    const weights=new Float32Array(await unpack(control.weights))
    if(joints.length!==4*hang.length || weights.length!==joints.length) throw Error('Control incompatible')
    const original=new THREE.BufferGeometry()
    original.setIndex(g.index)
    for (const [key,attribute] of Object.entries(g.attributes)) original.setAttribute(key,attribute)
    original.setAttribute('skinIndex',new THREE.BufferAttribute(joints,4))
    original.setAttribute('skinWeight',new THREE.BufferAttribute(weights,4))
    const temp=new THREE.SkinnedMesh(original,dress.material)
    temp.normalizeSkinWeights()
    variants.original=variant(original,false)
  }
  variants.shared=variant(g,data.sharedHem)
  return variants
}
