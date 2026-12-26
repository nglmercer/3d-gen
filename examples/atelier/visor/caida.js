import * as THREE from 'three'
import {SkirtLegs} from 'ara-skirt-legs'

// El archivo binario permanece intacto. Aplicamos el mismo shader del editor a una copia de cada material de la prenda.
export async function materialesDeAra(dress,materials) {
  const json=document.querySelector('#cloth')
  const data=JSON.parse(json.textContent)
  json.remove()
  const packed=Uint8Array.from(atob(data.hang), c=>c.charCodeAt(0))
  const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'))
  const hang=new Float32Array(await new Response(stream).arrayBuffer())
  const g=dress.geometry,a=g.attributes
  if(hang.length!==a.position.count || dress.skeleton.bones.some((b,i)=>data.rig.bones[i].name!==b.name)) {
    throw Error('El orden de la malla o de los huesos cambió al importar la prenda.')
  }
  const player=SkirtLegs.for({
    ...data,mesh:{
      materials:[{sharedHem:data.sharedHem}],
      hang,positions:a.position.array,joints:a.skinIndex.array,weights:a.skinWeight.array,
      groups:[{material:0,indices:g.index.array}]
    }
  })
  if(!player)throw Error('Faltan medidas de la falda de Ara.')
  const result=new Map()
  for(const material of materials){
    const enhanced=material.clone()
    player.dress(g,hang,[enhanced])
    result.set(material,enhanced)
  }
  return result
}
