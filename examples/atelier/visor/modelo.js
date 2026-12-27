import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { windImpulse } from './impulso.js'
import { hemStudy } from './ensayo.js'
import { hemGauge } from '../src/orilla.mjs'
import { materialesDeAra } from './caida.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const q = s => document.querySelector(s)
const all = s => [...document.querySelectorAll(s)]
const page = q('#modelo')
const stage = q('#stage')
const canvas = q('#scene')
let showModel = start, stop = () => {}
function route() {
  const tab = ['comparar','guia'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'modelo'
  for (const s of all('.page')) s.hidden = s.id !== tab
  for (const a of all('nav a')) {
    if (a.hash === '#' + tab) a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
  window.scrollTo(0,0)
  if (page.hidden) stop()
  else showModel()
}
function activate(attr, value) {
  for (const el of all('[data-'+attr+']')) el.setAttribute('aria-pressed',String(el.dataset[attr] === String(value)))
}
function each(attr, handler) {
  for(const btn of all('[data-'+attr+']')) btn.addEventListener('click',()=>handler(btn.dataset[attr]))
}

// The reading sections need neither a decoded GLB nor a WebGL context.
// A download can prepare the same bytes without starting the viewer.
let bytes
function modelBytes() {
  if(!bytes) {
    const binary=q('#binary'), raw=binary.textContent.trim()
    bytes=Uint8Array.fromBase64 ? Uint8Array.fromBase64(raw) : Uint8Array.from(atob(raw), c=>c.charCodeAt(0))
    q('#save').href=URL.createObjectURL(new Blob([bytes], {type:'model/gltf-binary'}))
    binary.remove()
  }
  return bytes
}
q('#save').addEventListener('click',modelBytes,{once:true})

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
  const renderer = new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'default'})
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
  const model=await new GLTFLoader().parseAsync(modelBytes().buffer,'')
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
      q('#inspection').hidden=false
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
    inspect()
  }
  function changeSkin(value) {
    if(value!=='shared')retime('baked')
    skin=value
    activate('skin',value)
    changeResponse(response)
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
  const test=dress && hemStudy(THREE,dress.skeleton)
  const notes={
    baked:'El GLB mueve 16 huesos. El bajo tarda en volver cuando desciende la pierna.',
    instant:'Los mismos huesos siguen cada pierna sin retraso. Solo cambia el movimiento del bajo.',
    fixed:'Los 16 huesos quedan en reposo respecto a la cadera. El muslo puede atravesar la tela.'
  }
  let response='baked'
  function changeResponse(value) {
    response=value
    activate('response',response)
    q('#response-note').textContent=notes[response]
    q('#save span').textContent=skin==='original'||response!=='baked'?'Guardar corregido':'Guardar GLB'
  }
  function retime(value) {
    if(value===response || !test || !clip)return
    const next=test.clip(clip,value)
    action.stop()
    action=mixer.clipAction(next)
    action.reset().play()
    changeResponse(value)
    pose(seconds)
  }
  each('response',value=>{
    if(skin!=='shared' || !['Run','Walk'].includes(clip?.name))return
    play(false)
    retime(value)
  })
  // Keep the evaluated rotation even when a spring is disabled. AnimationMixer
  // skips unchanged keyframes on a seek to the same time, so the visible
  // transform must never be mistaken for the imported unmuted rotation.
  const enabled={Hair:true,Gem:true,Cloth:true}
  const wind=windImpulse(THREE,face.skeleton,JSON.parse(q('#motion-data').textContent))
  const secondary=()=>wind.show(enabled)
  let gustHandle,gustDue=0
  function settle(){
    cancelAnimationFrame(gustHandle)
    wind.reset()
    secondary()
    delete q('#sway').dataset.gust
  }
  function gustFrame(now){
    if(page.hidden || document.hidden){settle();return}
    if(now>=gustDue){
      gustDue=now+1000/24
      const active=wind.step(now)
      secondary()
      if(!playing)render()
      if(!active){settle();return}
    }
    gustHandle=requestAnimationFrame(gustFrame)
  }
  q('#gust').onclick=()=>{
    cancelAnimationFrame(gustHandle)
    if(align)overlay(null)
    q('#sway').dataset.gust='active'
    wind.impulse(performance.now())
    gustDue=0
    gustHandle=requestAnimationFrame(gustFrame)
  }
  function refreshSwitches(){
    for(const button of all('[data-motion]'))button.setAttribute('aria-pressed',String(enabled[button.dataset.motion]))
  }
  each('motion',group=>{
    enabled[group]=!enabled[group]
    refreshSwitches()
    secondary()
    if(clip.name==='Reference')switchClip('Breeze')
    else render()
  })
  const mixer=new THREE.AnimationMixer(model.scene)
  let clip, action, seconds=0, playing=false, last=0, handle, frame='body', mood='base'
  const aligned=JSON.parse(q('#alignment').textContent)
  const trace=q('#trace'), plate=q('#template'), mix=q('#mix'), alpha=q('#opacity')
  let align=null, portraits
  function portraitViews(){
    if(portraits) return portraits
    // Crown, chin and nose from the actual skinned Reference pose. The drawing
    // has two rows and irregular margins. Use one scale and translation per view.
    const hair=[...painted.keys()].find(o=>o.material.name==='Camellia hair' || painted.get(o).name==='Camellia hair')
    const bounds=(object)=>{
      object.skeleton.update()
      const point=new THREE.Vector3(),nose=new THREE.Vector3(0,0,-Infinity)
      let top=-Infinity,base=Infinity
      for(const i of new Set(object.geometry.index.array)){
        object.getVertexPosition(i,point).applyMatrix4(object.matrixWorld)
        top=Math.max(top,point.y)
        base=Math.min(base,point.y)
        if(point.z>nose.z)nose.copy(point)
      }
      return {nose,top,base}
    }
    model.scene.updateMatrixWorld(true)
    const {top}=bounds(hair)
    const {base,nose}=bounds(face)
    const height=top-base
    const anchors=[[8,424,375],[13,413,848],[582,996,164],[581,997,956]]
    portraits=aligned.map(({angle},i)=>{
      const [crown,chin,pin]=anchors[i], pixels=chin-crown
      const radians=THREE.MathUtils.degToRad(angle)
      // The fourth drawing has no visible nose. Register it on the back centreline.
      const offset=i===3?0:nose.x*Math.cos(radians)-(nose.z-orbit.target.z)*Math.sin(radians)
      return {angle,bounds:i%2?[656,1312]:[0,656],top,height,pixels,
        axis:pin-offset*pixels/height,crown,rows:i<2?[0,565]:[565,1199],portrait:true}
    })
    return portraits
  }
  // The illustration is a separate, opt-in HTML layer. Snap the GLB to one of
  // the four calibrated cameras, project crown and sole, then scale uniformly.
  // Changing its opacity never affects any geometry, materials or the download.
  function registration() {
    if(!align)return
    const {bounds:[left,right],axis,height,pixels,crown,top}=align
    const px=stage.clientHeight*camera.zoom/(camera.top-camera.bottom)
    const ratio=height*px/pixels
    const a=plate.firstElementChild
    plate.style.width=(right-left)*ratio+'px'
    const [start,end]=align.rows || [0,a.naturalHeight]
    plate.style.height=(end-start)*ratio+'px'
    plate.style.left=(stage.clientWidth/2-(axis-left)*ratio)+'px'
    plate.style.top=(stage.clientHeight/2-(top-orbit.target.y)*px-(crown-start)*ratio)+'px'
    a.style.width=a.naturalWidth*ratio+'px'
    a.style.left=-left*ratio+'px'
    a.style.top=-start*ratio+'px'
    plate.style.opacity=String(Number(alpha.value)/100)
  }
  function overlay(view) {
    align=view
    if(view) {
      const src=view.portrait?'referencias/Rostro.png':'referencias/Aster.png'
      if(plate.firstElementChild.getAttribute('src')!==src)plate.firstElementChild.src=src
    }
    plate.hidden=mix.hidden=!align
    trace.setAttribute('aria-pressed',String(!!align))
    registration()
  }
  alpha.oninput=registration
  plate.firstElementChild.onload=registration
  plate.firstElementChild.onerror=()=>{overlay(null); trace.disabled=true}
  const scale=q('#time')
  const stamp=q('#stamp')
  const control=q('#playback')
  const economy=q('#economy')
  let due=0
  function density() {
    const ratio=Math.min(devicePixelRatio || 1,2)
    if(!playing || !economy.checked)return ratio
    const area=Math.max(1,stage.clientWidth*stage.clientHeight)
    return Math.min(ratio,1,Math.sqrt(524288/area))
  }
  function updateBudget(redraw=false){
    if(page.hidden || document.hidden) return
    const ratio=density()
    if(renderer.getPixelRatio()!==ratio) {
      renderer.setPixelRatio(ratio)
      redraw=true
    }
    if(redraw) render()
  }
  economy.onchange=()=>updateBudget()
  const expressions={base:{},smile:{mouthSmile:.97,mouthUpperUp:.17,eyeSquintLeft:.18,eyeSquintRight:.18},
    wink:{mouthSmile:.86,eyeBlinkLeft:1,browOuterUpRight:.35},aa:{viseme_aa:.95}}
  const weights=face.morphTargetInfluences
  const rest=weights.slice()
  function render(fromTick=false) {
    if(page.hidden || document.hidden) return
    // Orbit, zoom and the buttons update state between frames. Let the same
    // playback tick paint those changes so dragging cannot bypass the limit.
    if(playing && economy.checked && !fromTick) return
    registration()
    shadow.quaternion.copy(camera.quaternion)
    renderer.render(scene,camera)
  }
  const inspection=q('#inspection'), result=q('#sample'), status=q('#measurement')
  const inspectionVisible=()=>inspection.open && !page.hidden && !document.hidden
  let gauge, pending
  function inspect() {
    clearTimeout(pending)
    const active=!!variants && inspectionVisible() && !!clip
    status.setAttribute('aria-busy',String(active && !playing))
    result.hidden=true
    delete result.dataset.measurement
    if(!active) return
    const showStudy=skin==='shared' && (clip.name==='Run' || clip.name==='Walk')
    q('#joint-study').hidden=!showStudy
    q('#joint-reading').hidden=!showStudy || response==='baked'
    for(const link of all('[data-step]')) {
      const match=!playing && clip.name==='Run' && Math.abs(Number(link.dataset.step)-seconds)<.0002
      link.setAttribute('aria-pressed',String(match))
    }
    const tip=q('#measure-tip')
    tip.hidden=false
    tip.textContent=playing?'Pausa el movimiento para medir la falda.':'Midiendo la falda…'
    if(playing) return
    // Measure only a paused frame. Do not add any CPU work to the animation loop.
    pending=setTimeout(()=>{
      if(!inspectionVisible() || playing) {
        status.setAttribute('aria-busy','false')
        return
      }
      gauge??=hemGauge(THREE,dress.geometry)
      model.scene.updateMatrixWorld(true)
      dress.skeleton.update()
      const reading=gauge.compare(dress,variants[skin].player)
      const visible=cloth==='glb'?reading.glb:reading.araCPU
      const count=gauge.edges.size.toLocaleString('es-ES')
      const number=n=>n.toLocaleString('es-ES',{minimumFractionDigits:2,maximumFractionDigits:3})
      q('#stretch').textContent=number(visible.stretch_max)+'×'
      q('#push').textContent=number(reading.correction_max_mm)+' mm'
      q('#hem-note').textContent='Se miden '+count+' aristas en los últimos 117 mm. Un valor de 1× conserva la longitud original. El desplazamiento compara el GLB con Ara en esta misma pose.'
      const angle=response==='baked'?0:test.angle(clip,seconds)
      q('#joint-angle').textContent=number(angle)+'°'
      result.dataset.measurement=JSON.stringify({time:seconds,clip:clip.name,skin,cloth,response,angle,edges:gauge.edges.size,...reading})
      result.hidden=false
      tip.hidden=true
      status.setAttribute('aria-busy','false')
    },90)
  }
  inspection.ontoggle=()=>{
    if(inspection.open)play(false)
    else {
      retime('baked')
      inspect()
    }
  }
  each('step',v=>{
    if(clip?.name!=='Run')switchClip('Run',false)
    play(false)
    pose(Number(v))
  })
  function pose(time,fromTick=false) {
    seconds=Math.max(0,Math.min(time,clip.duration-.0001))
    scale.value=seconds
    stamp.textContent=seconds.toFixed(2).replace('.',',')+' s'
    for(let i=0;i<rest.length;i++) weights[i]=rest[i]
    wind.restore()
    mixer.setTime(seconds)
    wind.capture()
    secondary()
    for(let i=0;i<rest.length;i++) rest[i]=weights[i]
    for(const [name,value] of Object.entries(expressions[mood])) weights[face.morphTargetDictionary[name]]=value
    render(fromTick)
    if(!playing)inspect()
  }
  function tick(now) {
    if (!playing) return
    // Limit work during playback only. Use elapsed time to preserve clip speed.
    if(economy.checked) {
      if(now+.5 < due) {
        handle=requestAnimationFrame(tick)
        return
      }
      const interval=1000/24
      due=(now-due>interval ? now : due)+interval
    } else due=now
    const next=seconds+Math.max(0,now-last)*.001
    last=Math.max(last,now)
    if(clip.name==='Breeze'&&next>=clip.duration){
      play(false)
      pose(0)
      return
    }
    pose(next%clip.duration,true)
    handle=requestAnimationFrame(tick)
  }
  function play(on) {
    // A small canvas can retain its density on pause. Flush any camera change
    // that would otherwise wait for the now cancelled animation frame.
    const pausing=playing && !on
    playing=on
    cancelAnimationFrame(handle)
    updateBudget(pausing)
    if(on) {
      last=due=performance.now()
      handle=requestAnimationFrame(tick)
    }
    control.querySelector('use').setAttribute('href',on?'#pause':'#play')
    control.title=on?'Pausar':'Reproducir'
    control.setAttribute('aria-label',control.title)
    inspect()
  }
  stop=()=>{settle();play(false)}
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) stop()
    else if(!page.hidden) {
      fit()
      inspect()
    }
  })
  function switchClip(name,autoplay=true) {
    settle()
    if(name!=='Reference' && align)overlay(null)
    if(action) action.stop()
    changeResponse('baked')
    clip=model.animations.find(c=>c.name===name)
    if(!clip)throw Error('Falta el movimiento '+name)
    action=mixer.clipAction(clip)
    action.reset().play()
    scale.max=clip.duration
    activate('clip',name)
    const still=name==='Reference'
    q('.timebar').hidden=still
    q('#play-budget').hidden=still
    if(name!=='Idle' && name!=='Breeze' && !still && frame==='face') crop('body')
    play(autoplay && !still)
    pose(name==='Idle'?1/3:0)
  }
  function aim(t) {
    camera.position.set(Math.sin(t)*4,0,Math.cos(t)*4).add(orbit.target)
    orbit.update()
  }
  function resize(reset=false) {
    if(page.hidden || document.hidden) return
    const w=stage.clientWidth,h=stage.clientHeight
    if(!w || !h) return
    renderer.setPixelRatio(density())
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
  const fit=()=>resize(false)
  function crop(next) {
    if(next!==frame && align)overlay(null)
    frame=next
    activate('frame',frame)
    resize(true)
  }
  function angleSync() {
    const azimuth=orbit.getAzimuthalAngle()
    const distance=angle=>{
      const delta=azimuth-THREE.MathUtils.degToRad(angle)
      return Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))
    }
    // Highlight nearby views, but keep the overlay only at its calibrated angle.
    const rounded=[0,37,90,180].find(n=>distance(n)<THREE.MathUtils.degToRad(2))
    if(align && (distance(align.angle)>.0001 || Math.abs(orbit.getPolarAngle()-Math.PI/2)>.0001))overlay(null)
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
  function showAligned(view) {
    if(align)overlay(null)
    mood='base'
    activate('mood',mood)
    switchClip('Reference',false)
    crop(frame)
    aim(THREE.MathUtils.degToRad(view.angle))
    overlay(frame==='face'?portraitViews().find(v=>v.angle===view.angle):view)
  }
  each('angle',v=>{
    if(align)showAligned(aligned.find(a=>a.angle===Number(v)))
    else aim(THREE.MathUtils.degToRad(Number(v)))
  })
  trace.onclick=()=>{
    if(align){ overlay(null); return }
    const azimuth=orbit.getAzimuthalAngle()
    const score=v=>Math.cos(azimuth-THREE.MathUtils.degToRad(v.angle))
    showAligned(aligned.reduce((a,b)=>score(b)>score(a)?b:a))
  }
  // Prevent a pan from moving the camera target away from the registration axis.
  canvas.addEventListener('pointerdown',ev=>{if(align && (ev.button===2 || ev.ctrlKey || ev.metaKey || ev.shiftKey || !ev.isPrimary))overlay(null)})
  if(plate.firstElementChild.complete && !plate.firstElementChild.naturalWidth)trace.disabled=true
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
    overlay(null)
    alpha.value='50'
    for(const name of Object.keys(enabled))enabled[name]=true
    refreshSwitches()
    secondary()
    changeSkin('shared')
    cloth='glb'
    activate('cloth',cloth)
    mood='base'
    surface('painted')
    activate('mood',mood)
    crop('body')
    aim(0)
    switchClip('Reference',false)
  }
  control.onclick=()=>play(!playing)
  scale.oninput=()=>{stop();pose(Number(scale.value))}
  resize(true)
  aim(0)
  switchClip('Reference',false)
  function poseDeCarrera() {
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
  showModel=()=>{
    fit()
    poseDeCarrera()
    inspect()
  }
  poseDeCarrera()
  q('#loading').hidden=true
  for(const control of all('#modelo [inert]')) control.removeAttribute('inert')
  stage.dataset.ready='true'
}
function start() {
  if(page.hidden || document.hidden) return
  document.removeEventListener('visibilitychange',start)
  // A second navigation while the loader is pending must not start another copy.
  showModel=()=>{}
  page.setAttribute('aria-busy','true')
  main().catch(e=>{
    console.error(e)
    canvas.hidden=true
    q('#fallback').hidden=false
    q('#loading').textContent='Vista fija. Activa WebGL 2 para girar el modelo.'
    for(const el of all('.lab button,.lab input')) el.disabled=true
    stage.dataset.ready='fallback'
  }).finally(()=>page.setAttribute('aria-busy','false'))
}
window.addEventListener('hashchange',route)
document.addEventListener('visibilitychange',start)
route()
