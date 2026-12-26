import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { materialesDeAra } from './caida.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const q = s => document.querySelector(s)
const all = s => [...document.querySelectorAll(s)]
const page = q('#modelo')
const stage = q('#stage')
const canvas = q('#scene')
let fit = () => {}, stop = () => {}, poseDeCarrera = () => {}
function route() {
  const tab = ['comparar','guia'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'modelo'
  for (const s of all('.page')) s.hidden = s.id !== tab
  for (const a of all('nav a')) {
    if (a.hash === '#' + tab) a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
  window.scrollTo(0,0)
  if (!page.hidden) {
    fit()
    poseDeCarrera()
  } else stop()
}
window.addEventListener('hashchange',route)
route()
function activate(attr, value) {
  for (const el of all('[data-'+attr+']')) el.setAttribute('aria-pressed',String(el.dataset[attr] === String(value)))
}
function each(attr, handler) {
  for(const btn of all('[data-'+attr+']')) btn.addEventListener('click',()=>handler(btn.dataset[attr]))
}

const raw = q('#binary').textContent.trim()
const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(raw) : Uint8Array.from(atob(raw), c=>c.charCodeAt(0))
q('#binary').remove()
const modelURL = URL.createObjectURL(new Blob([bytes], { type:'model/gltf-binary' }))
q('#save').href = modelURL

function ground() {
  const n=96, alpha=new Uint8Array(n*n*4)
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const d=((i-n/2)/n)**2+((j-n/2)/n)**2
    alpha.set([52,37,49,Math.round(49*Math.exp(-23*d))],(i+n*j)*4)
  }
  const texture=new THREE.DataTexture(alpha,n,n,THREE.RGBAFormat)
  texture.colorSpace=THREE.SRGBColorSpace
  texture.magFilter=THREE.LinearFilter
  texture.needsUpdate=true
  const s=new THREE.Mesh(new THREE.PlaneGeometry(1.38,.37),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}))
  s.position.y=.006
  return s
}

// Each glTF primitive references the same vertex pool. Avoid identical GPU morph textures on rigid groups.
// Inspect every indexed vertex first, preserving all morphs if the primitive is ever affected.
function skipEmptyMorphs(mesh) {
  const g=mesh.geometry
  if (!g.index || !g.morphAttributes.position) return
  const used=new Set(g.index.array)
  for (const attr of Object.values(g.morphAttributes).flat()) for (const i of used) {
    if(attr.getX(i) || attr.getY(i) || attr.getZ(i)) return
  }
  g.morphAttributes={}
}

async function main() {
  const renderer = new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'})
  renderer.outputColorSpace=THREE.SRGBColorSpace
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,.01,32)
  camera.position.set(0,.84,4)
  const orbit=new OrbitControls(camera,canvas)
  orbit.minZoom=.56
  orbit.maxZoom=6
  orbit.minPolarAngle=.18
  orbit.maxPolarAngle=2.17
  orbit.enableDamping=false
  orbit.zoomSpeed=.8
  const shadow=ground()
  scene.add(shadow, new THREE.HemisphereLight(0xfffbfe,0xf1e4de,2.1))
  const sun=new THREE.DirectionalLight(0xfff3df,2.3)
  sun.position.set(-3,5,4)
  scene.add(sun)
  const edge=new THREE.DirectionalLight(0xf5efff,1.8)
  edge.position.set(2,2,-3)
  scene.add(edge)
  const model=await new GLTFLoader().parseAsync(bytes.buffer,'')
  scene.add(model.scene)
  let face
  model.scene.traverse(o=>{
    if(!o.isMesh) return
    if(o.material.name==='Camellia face') face=o
    else skipEmptyMorphs(o)
    if(o.material.map) o.material.map.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8)
    o.frustumCulled=false
  })
  if(!face?.morphTargetDictionary) throw Error('Falta la malla de expresiones')
  const clay=new THREE.MeshStandardMaterial({color:0xd3c7c2,roughness:.91,metalness:0,side:THREE.DoubleSide})
  const mesh=new THREE.MeshBasicMaterial({color:0x3f394d,wireframe:true,side:THREE.DoubleSide})
  const painted=new Map()
  model.scene.traverse(o=>{if(o.isMesh)painted.set(o,o.material)})
  let cloth='glb',skin='shared',currentMode='painted',variants=null
  const dress=[...painted.keys()].find(ob=>ob.material.name==='Dress')
  if(dress && typeof DecompressionStream!=='undefined') {
    try {
      variants=await materialesDeAra(dress,[dress.material,clay,mesh])
      q('#drape-control').hidden=false
      q('#skin-control').hidden=!variants.original
    } catch(e) {console.warn('Solo GLB disponible',e)}
  }
  function surface(mode) {
    currentMode=mode
    for (const [o,original] of painted) {
      const basic=mode==='mesh'?mesh:mode==='clay'?clay:original
      if(o===dress && variants) {
        const option=variants[skin]
        o.geometry=option.geometry
        o.material=cloth==='ara'?option.adjusted.get(basic):basic
      } else o.material=basic
    }
    activate('mode',mode)
    render()
  }
  function changeSkin(value) {
    skin=value
    activate('skin',value)
    q('#save span').textContent=value==='original'?'Guardar corregido':'Guardar GLB'
  }
  each('skin',value=>{
    if(!variants?.[value])return
    changeSkin(value)
    surface(currentMode)
  })
  each('cloth',value=>{
    if(!variants) return
    cloth=value
    activate('cloth',cloth)
    surface(currentMode)
  })
  const mixer=new THREE.AnimationMixer(model.scene)
  let clip, action, seconds=0, playing=false, last=0, handle, frame='body', mood='base'
  const scale=q('#time')
  const stamp=q('#stamp')
  const control=q('#playback')
  const expressions={base:{},smile:{mouthSmile:.97,mouthUpperUp:.17,eyeSquintLeft:.18,eyeSquintRight:.18},
    wink:{mouthSmile:.86,eyeBlinkLeft:1,browOuterUpRight:.35},aa:{viseme_aa:.95}}
  const weights=face.morphTargetInfluences
  const rest=weights.slice()
  function render() {
    if(page.hidden) return
    shadow.quaternion.copy(camera.quaternion)
    renderer.render(scene,camera)
  }
  function pose(time) {
    seconds=Math.max(0,Math.min(time,clip.duration-.0001))
    scale.value=seconds
    stamp.textContent=seconds.toFixed(2).replace('.',',')+' s'
    for(let i=0;i<rest.length;i++) weights[i]=rest[i]
    mixer.setTime(seconds)
    for(let i=0;i<rest.length;i++) rest[i]=weights[i]
    for(const [name,value] of Object.entries(expressions[mood])) weights[face.morphTargetDictionary[name]]=value
    render()
  }
  function tick(now) {
    if (!playing) return
    const next=seconds+Math.min(.1,(now-last)*.001)
    last=now
    pose(next%clip.duration)
    handle=requestAnimationFrame(tick)
  }
  function play(on) {
    playing=on
    cancelAnimationFrame(handle)
    if(on) {
      last=performance.now()
      handle=requestAnimationFrame(tick)
    }
    control.querySelector('use').setAttribute('href',on?'#pause':'#play')
    control.title=on?'Pausar':'Reproducir'
    control.setAttribute('aria-label',control.title)
  }
  stop=()=>play(false)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  function switchClip(name,autoplay=true) {
    play(false)
    if(action) action.stop()
    clip=model.animations.find(c=>c.name===name)
    if(!clip)throw Error('Falta el movimiento '+name)
    action=mixer.clipAction(clip)
    action.reset().play()
    scale.max=clip.duration
    activate('clip',name)
    if(name!=='Idle' && frame==='face') crop('body')
    pose(name==='Idle'?1/3:0)
    play(autoplay)
  }
  function aim(t) {
    camera.position.set(Math.sin(t)*4,0,Math.cos(t)*4).add(orbit.target)
    orbit.update()
    render()
  }
  function resize(reset=false) {
    const w=stage.clientWidth,h=stage.clientHeight
    if(!w || !h) return
    renderer.setPixelRatio(Math.min(2,devicePixelRatio||1))
    renderer.setSize(w,h,false)
    const close=frame==='face'
    const top=w>810?64:74, bottom=w>560?97:81
    const span=Math.max((close?.374:1.708)*h/(h-top-bottom),(close?.348:1.18)*h/w)
    camera.left=-span*w/h/2
    camera.right=span*w/h/2
    camera.top=span/2
    camera.bottom=-span/2
    const y=(close?1.531:.843)-(bottom-top)*span/h/2
    const offset=new THREE.Vector3(0,y,close?.055:0).sub(orbit.target)
    camera.position.add(offset)
    orbit.target.add(offset)
    if(reset)camera.zoom=1
    camera.updateProjectionMatrix()
    orbit.update()
    render()
  }
  fit=()=>resize(false)
  function crop(next) {
    frame=next
    activate('frame',frame)
    resize(true)
  }
  function angleSync() {
    const a=THREE.MathUtils.radToDeg(orbit.getAzimuthalAngle())
    const rounded=[0,40,90,180].find(n=>Math.abs(a-n)<2 || n===180&&a< -178)
    activate('angle',rounded)
    render()
  }
  orbit.addEventListener('change',angleSync)
  const ro=new ResizeObserver(fit)
  ro.observe(stage)
  canvas.addEventListener('keydown',ev=>{
    if(ev.key==='ArrowLeft'||ev.key==='ArrowRight'){
      ev.preventDefault()
      aim(orbit.getAzimuthalAngle()+(ev.key==='ArrowLeft'?-1:1)*Math.PI/12)
    }
  })
  each('angle',v=>aim(THREE.MathUtils.degToRad(Number(v))))
  each('frame',v=>crop(v))
  each('mode',surface)
  each('mood',v=>{
    mood=v
    if(v!=='base'){
      if(clip.name!=='Idle') switchClip('Idle',false)
      if(frame!=='face') crop('face')
    }
    activate('mood',mood)
    pose(seconds)
  })
  each('clip',name=>switchClip(name))
  q('#reset').onclick=()=>{
    changeSkin('shared')
    cloth='glb'
    activate('cloth',cloth)
    mood='base'
    surface('painted')
    activate('mood',mood)
    crop('body')
    aim(0)
    switchClip('Idle',false)
  }
  control.onclick=()=>play(!playing)
  scale.oninput=()=>{stop();pose(Number(scale.value))}
  resize(true)
  aim(0)
  switchClip('Idle',false)
  poseDeCarrera=()=>{
    const tiempo = {'#carrera-040':.4,'#carrera-070':.7}[location.hash]
    if(tiempo===undefined) return
    changeSkin('shared')
    cloth='glb'
    activate('cloth',cloth)
    mood='base'
    activate('mood',mood)
    surface('painted')
    crop('body')
    aim(0)
    switchClip('Run',false)
    pose(tiempo)
  }
  poseDeCarrera()
  q('#loading').hidden=true
  stage.dataset.ready='true'
}
main().catch(e=>{
  console.error(e)
  canvas.hidden=true
  q('#fallback').hidden=false
  q('#loading').textContent='Vista fija. Activa WebGL 2 para girar el modelo.'
  for(const el of all('.lab button,.lab input')) el.disabled=true
  stage.dataset.ready='fallback'
})
