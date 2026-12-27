import { apoyo } from '../src/apoyo.mts'

// Capture bind rotations once, while GLTFLoader's skeleton is still at rest.
// The control clips share every track except the 16 local hem rotations.
export function hemStudy(THREE, skeleton) {
  const bones=skeleton.bones
  const joints=bones.map(b=>({
    name:b.name, parent:bones.indexOf(b.parent),
    rotation:b.quaternion.toArray(), translation:b.position.toArray()
  }))
  const controls=new Map()
  const vector=new THREE.Quaternion()
  function build(source) {
    const lookup=new Map(source.tracks.map(t=>[t.name,t]))
    const rotation=name=>{
      const track=lookup.get(name+'.quaternion')
      if(!track||track.getValueSize()!==4)throw Error('Falta la rotación de '+name)
      return track
    }
    const left=rotation('LeftUpLeg'), right=rotation('RightUpLeg')
    const at=(track,i)=>Array.from(track.values.subarray(4*i,4*i+4))
    const frames=Array.from(left.times,(_,i)=>[at(left,i),at(right,i)])
    const direct=apoyo(joints,frames)
    const byTrack=new Map()
    const compare=[]
    for(let i=0;i<16;i++){
      const name='Hem'+String(1+i).padStart(2,'0')
      const index=joints.findIndex(b=>b.name===name)
      const original=rotation(name)
      if(original.times.length!==frames.length || !original.times.every((t,k)=>t===left.times[k] && t===right.times[k]))
        throw Error('Reloj incompatible en '+name)
      const fixed=original.clone(), instant=original.clone()
      for(let k=0;k<frames.length;k++){
        fixed.values.set(joints[index].rotation,4*k)
        instant.values.set(direct[k][i],4*k)
      }
      byTrack.set(original,{fixed,instant})
      compare.push({bone:bones[index],saved:original.createInterpolant()})
    }
    const variant=mode=>new THREE.AnimationClip(source.name,source.duration,
      source.tracks.map(t=>byTrack.get(t)?.[mode]??t),source.blendMode)
    return {instant:variant('instant'),fixed:variant('fixed'),compare}
  }
  return {
    clip(source,mode){
      if(mode==='baked')return source
      if(!controls.has(source))controls.set(source,build(source))
      return controls.get(source)[mode]
    },
    angle(source,time){
      const sample=controls.get(source)
      if(!sample)return 0
      return +THREE.MathUtils.radToDeg(Math.max(...sample.compare.map(({saved,bone})=>{
        vector.fromArray(saved.evaluate(time)).normalize()
        return vector.angleTo(bone.quaternion.clone().normalize())
      }))).toFixed(3)
    }
  }
}
