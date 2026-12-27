/** Comprueba únicamente archivos de la carpeta y una instancia de navegador desechable. */
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mkdir, readFile, access } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { mkdtemp } from 'node:fs/promises'

const base=dirname(fileURLToPath(import.meta.url))
const root=resolve(base,'..')
const req=createRequire(import.meta.url)
const {chromium}=req(req.resolve('playwright',{paths:[base]}))
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio']})
const quick=process.argv.includes('--rapido')
const temp=await mkdtemp(join(tmpdir(),'aster-ver-'))
const evidence=process.env.ASTER_SHOTS ? resolve(process.env.ASTER_SHOTS) : join(root,'vistas')
await mkdir(evidence,{recursive:true})
const log=[]
const ext=[]
try{
  const page=await browser.newPage({viewport:{width:1376,height:896},acceptDownloads:true,deviceScaleFactor:1})
  page.setDefaultTimeout(50000)
  page.on('console',e=>{if(e.type()==='error'){console.log(e.text().slice(0,192));log.push(e.text().slice(0,128))}})
  page.on('pageerror',e=>{console.log(e.message);log.push(e.message)})
  page.on('request',r=>{if(/^https?:/i.test(r.url()))ext.push(r.url())})
  await page.route(/^https?:/i,r=>r.abort())
  const downloadModel=async name=>{
    const download=page.waitForEvent('download')
    await page.click('#save')
    const file=await download
    const save=join(temp,name+'-'+file.suggestedFilename())
    await file.saveAs(save)
    assert.ok((await readFile(save)).equals(await readFile(join(root,'modelo/Aster-fisica.glb'))),'archivo de descarga diferente')
  }
  // Abrir las dos secciones de lectura sin preparar el modelo ni sus mandos.
  await page.goto(pathToFileURL(join(root,'Ver.html')).href+'#guia',{waitUntil:'load'})
  await page.waitForSelector('#guia:visible')
  assert.equal(await page.locator('#binary').count(),1)
  await page.click('nav a[href="#comparar"]')
  await page.waitForSelector('#comparar:visible')
  assert.equal(await page.locator('#binary').count(),1)
  assert(await page.locator('[data-clip=Run]').evaluate(el=>!!el.closest('[inert]')))
  await downloadModel('sin-visor')
  assert.equal(await page.locator('#binary').count(),0)
  assert.equal(await page.getAttribute('#modelo','aria-busy'),null)
  assert.equal(await page.getAttribute('#stage','data-ready'),null)
  await page.click('nav a[href="#modelo"]')
  await page.waitForSelector('#stage[data-ready]')
  assert.equal(await page.getAttribute('#modelo','aria-busy'),'false')
  assert.equal(await page.locator('#modelo [inert]').count(),0)
  const shot=async name=>{await page.screenshot({path:join(evidence,'visor-'+name+'.png')})}
  const size=async (width,height)=>{
    await page.setViewportSize({width,height})
    await page.waitForTimeout(520)
    assert.equal(await page.evaluate(()=>document.body.scrollWidth<=window.innerWidth+1),true,'desbordamiento a '+width)
  }
  await shot('cuerpo')
  assert.equal(await page.locator('#stage').getAttribute('data-ready'),'true')
  const pressed=async selector=>{await page.click(selector);assert.equal(await page.getAttribute(selector,'aria-pressed'),'true')}
  assert.equal(await page.getAttribute('[data-clip=Reference]','aria-pressed'),'true')
  assert.equal(await page.isVisible('.timebar'),false)
  await pressed('#trace')
  for (const angle of [0,37,90,180]) {
    await pressed('[data-angle="'+angle+'"]')
    await page.waitForFunction(()=>document.querySelector('#template img').naturalWidth===1536)
    assert.ok(await page.isVisible('#template'))
    const bounds=await page.locator('#template').boundingBox()
    const stage=await page.locator('#stage').boundingBox()
    assert.ok(bounds.height>stage.height*.66 && bounds.height<stage.height)
    assert.ok(bounds.x>stage.x && bounds.x+bounds.width<stage.x+stage.width)
    if(angle===0)await shot('registro')
  }
  await page.locator('#opacity').evaluate(el=>{el.value=27; el.dispatchEvent(new Event('input'))})
  assert.equal(await page.locator('#template').evaluate(el=>el.style.opacity),'0.27')
  // Cross the ±180° boundary by less than a degree. The button can stay
  // selected, but the sheet must no longer claim to match the camera.
  const scene=await page.locator('#scene').boundingBox()
  const x=scene.x+scene.width/2, y=scene.y+scene.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x-2,y)
  await page.mouse.up()
  assert.equal(await page.getAttribute('[data-angle="180"]','aria-pressed'),'true')
  assert.equal(await page.getAttribute('#trace','aria-pressed'),'false')
  assert.equal(await page.isVisible('#template'),false)
  await pressed('#trace')
  await page.keyboard.down('Meta')
  try { await page.mouse.click(x,y) } finally { await page.keyboard.up('Meta') }
  assert.equal(await page.getAttribute('#trace','aria-pressed'),'false')
  assert.equal(await page.isVisible('#template'),false)
  await pressed('#trace')
  await pressed('[data-angle="0"]')
  await pressed('[data-frame=face]')
  assert.equal(await page.isVisible('#template'),false)
  await shot('rostro')
  await pressed('#trace')
  for(const angle of [0,37,90,180]){
    await pressed('[data-angle="'+angle+'"]')
    await page.waitForFunction(()=>document.querySelector('#template img').naturalWidth===1312)
    assert.ok(await page.isVisible('#template'))
    const portrait=await page.locator('#template').boundingBox()
    const stage=await page.locator('#stage').boundingBox()
    assert.ok(portrait.height>stage.height*.54 && portrait.height<stage.height*1.05)
    if(angle===0)await shot('registro-rostro')
  }
  await pressed('[data-angle="0"]')
  await page.click('#trace')
  assert.equal(await page.isVisible('#template'),false)
  await pressed('[data-mood=wink]')
  await shot('guino')
  await pressed('[data-mood=smile]')
  await pressed('[data-mood=aa]')
  await pressed('[data-mood=base]')
  await pressed('[data-angle="37"]')
  await pressed('[data-mode=clay]')
  await shot('arcilla')
  await pressed('[data-mode=mesh]')
  await shot('malla')
  await pressed('[data-mode=painted]')
  await pressed('[data-angle="90"]')
  await pressed('[data-angle="180"]')
  await page.click('#reset')
  const pixels=()=>page.locator('#scene').evaluate(c=>c.width*c.height)
  const fullResolution=await pixels()
  assert(await page.isChecked('#economy'))
  for (const name of ['Walk','Run','Wave','Idle']){
    const sel='[data-clip='+name+']'
    await pressed(sel)
    assert.equal(await page.isVisible('.timebar'),true)
    assert.equal(await page.isVisible('#template'),false)
    const firstTime=await page.inputValue('#time')
    await page.waitForFunction(first=>document.querySelector('#time').value!==first,firstTime)
    assert(await pixels()<=Math.min(524288,fullResolution))
    if(name==='Walk') {
      await page.uncheck('#economy')
      assert.equal(await pixels(),fullResolution)
      await page.check('#economy')
      const reduced=await pixels()
      assert(reduced<=Math.min(524288,fullResolution))
      const paused=await page.evaluate(async ()=>{
        const canvas=document.querySelector('#scene'), time=document.querySelector('#time')
        Object.defineProperty(document,'hidden',{configurable:true,value:true})
        try {
          document.dispatchEvent(new Event('visibilitychange'))
          const t=time.value
          await new Promise(resolve=>setTimeout(resolve,180))
          return [document.querySelector('#playback').getAttribute('aria-label'),
            canvas.width*canvas.height,t===time.value]
        } finally {
          delete document.hidden
          document.dispatchEvent(new Event('visibilitychange'))
        }
      })
      assert.deepEqual(paused,['Reproducir',reduced,true])
      assert.equal(await pixels(),fullResolution)
      await page.click('#playback')
    }
    await page.click('#playback')
    assert.equal(await pixels(),fullResolution)
    assert.equal(await page.getAttribute('#playback','aria-label'),'Reproducir')
    await page.locator('#time').evaluate(el=>{el.value=String(Number(el.max)*.36);el.dispatchEvent(new Event('input'))})
    if(name==='Wave') await shot('saludo')
    console.log(name,await page.innerText('#stamp'))
  }
  // Un turno síncrono de navegador con tiempos conocidos. Contar los borrados
  // de WebGL distingue un giro de cámara que dibuja de otro que espera al reloj.
  const timing=await page.evaluate(()=>{
    const gl=document.querySelector('#scene').getContext('webgl2')
    const clear=gl.clear, request=window.requestAnimationFrame, cancel=window.cancelAnimationFrame
    const play=document.querySelector('#playback'), time=document.querySelector('#time')
    let now=0, next, draws=0
    const step=ms=>{
      now=ms
      const tick=next
      next=null
      tick(now)
      const sample=[time.valueAsNumber,draws>0]
      draws=0
      return sample
    }
    try {
      Object.defineProperty(performance,'now',{configurable:true,value:()=>now})
      window.requestAnimationFrame=fn=>{next=fn;return -1}
      window.cancelAnimationFrame=()=>{next=null}
      gl.clear=mask=>{draws++;clear.call(gl,mask)}
      document.querySelector('[data-clip=Walk]').click()
      step(0)
      document.querySelector('[data-angle="37"]').click()
      document.querySelector('[data-angle="90"]').click()
      const early=step(40), due=step(42), late=step(242)
      play.click()
      const paused=!next
      now=2000
      play.click()
      const resumed=step(2050)[0]
      play.click()
      return {early,due,late,paused,resumed}
    } finally {
      delete performance.now
      delete gl.clear
      window.requestAnimationFrame=request
      window.cancelAnimationFrame=cancel
    }
  })
  assert.deepEqual(timing,{early:[0,false],due:[.042,true],late:[.242,true],paused:true,resumed:.292})
  await page.click('#reset')
  // Limit the comparison to the cloth area. The navigation and button focus rings change with the mouse.
  const sampleSkirt = async () => {
    const s=await page.locator('#scene').boundingBox()
    const clip={x:s.x+s.width*.39,y:s.y+s.height*.39,width:s.width*.22,height:s.height*.22}
    await page.mouse.move(5,5)
    await page.waitForTimeout(200)
    return page.screenshot({clip,animations:'disabled'})
  }
  const changedPixels = async (first,second) => page.evaluate(async ([a,b])=>{
    const rgba=async data=>{
      const raw=Uint8Array.from(atob(data),s=>s.charCodeAt(0))
      const bm=await createImageBitmap(new Blob([raw],{type:'image/png'}))
      const ctx=new OffscreenCanvas(bm.width,bm.height).getContext('2d')
      ctx.drawImage(bm,0,0)
      return ctx.getImageData(0,0,bm.width,bm.height).data
    }
    const p=await rgba(a),q=await rgba(b)
    if (p.length!==q.length) throw Error('Encuadres incompatibles')
    let n=0
    for(let k=0;k<p.length;k+=4)
      if(Math.abs(p[k]-q[k])+Math.abs(p[k+1]-q[k+1])+Math.abs(p[k+2]-q[k+2])>18) n++
    return n/(p.length/4)
  },[first.toString('base64'),second.toString('base64')])
  // Compare just the rendered model, never a changing control or a focus ring.
  await pressed('[data-frame=face]')
  await pressed('[data-clip=Breeze]')
  await page.locator('#time').evaluate(el=>{
    el.value='.98'
    el.dispatchEvent(new Event('input'))
  })
  assert.equal(await page.getAttribute('#playback','aria-label'),'Reproducir')
  const sampleMotion=async()=>{
    const {x,y,width:w,height:h}=await page.locator('#scene').boundingBox()
    return page.screenshot({clip:{x:x+w*.17,y:y+h*.1,width:.66*w,height:h*.76},animations:'disabled'})
  }
  for(const category of ['Hair','Gem','Cloth']){
    if(category==='Cloth')await pressed('[data-frame=body]')
    const button='[data-motion='+category+']'
    await page.mouse.move(2,2)
    const active=await sampleMotion()
    await page.click(button)
    assert.equal(await page.getAttribute(button,'aria-pressed'),'false')
    const difference=await changedPixels(active,await sampleMotion())
    assert(difference>.00007,category+' sin efecto en la geometría '+difference)
    await pressed(button)
    assert(await changedPixels(active,await sampleMotion())<.00002,'Giro no reversible '+category)
    assert.equal(await page.inputValue('#time'),'0.98')
    console.log('Brisa',category,difference)
  }
  await page.click('#reset')
  await pressed('[data-frame=face]')
  // Trigger and step the live impulse on the paused Reference pose. Leave
  // the clip clock at zero, including on software renderers slower than 24 Hz.
  const restImage=await sampleMotion()
  await page.evaluate(()=>{
    const original=window.requestAnimationFrame
    const queued=[]
    window.requestAnimationFrame=callback=>queued.push(callback)
    try{
      const now=performance.now()
      document.querySelector('#gust').click()
      queued.shift()(now+235)
      window.finishImpulse=()=>queued.shift()(now+2200)
    }finally{window.requestAnimationFrame=original}
  })
  assert(await changedPixels(restImage,await sampleMotion())>.001,'El impulso no llega al pelo')
  await page.evaluate(()=>{window.finishImpulse();delete window.finishImpulse})
  assert(await changedPixels(restImage,await sampleMotion())<.00002,'El impulso no se detiene')
  assert.equal(await page.inputValue('#time'),'0')
  await page.click('#reset')
  const compareWeights=await access(join(root,'comprobaciones/Control.glb')).then(()=>true,()=>false)
  // Once the GLB clears the leg the shader can be a pixel-perfect no-op.
  // Check geometry against the independent loader, and bound the *extra* change
  // relative to the original weights instead of requiring visible deformation.
  const inspect=async (skin,cloth,time)=>{
    await page.waitForSelector('#sample[data-measurement]:visible')
    assert.equal(await page.getAttribute('#measurement','role'),'status')
    assert.equal(await page.getAttribute('#measurement','aria-busy'),'false')
    const x=JSON.parse(await page.getAttribute('#sample','data-measurement'))
    assert.deepEqual([x.skin,x.cloth,x.time,x.clip],[skin,cloth,time,'Run'])
    assert.ok(x.edges>25000)
    assert.ok(x.glb.stretch_max>=1 && x.araCPU.stretch_max>=1 && x.correction_max_mm>=0)
    if(!quick){
      const label=skin==='original'?'antes':'despues'
      const saved=JSON.parse(await readFile(join(root,'comprobaciones','motores-'+label+'.json'),'utf8'))
      const pose=saved.rows.find(r=>r.clip==='Run' && r.frame===Math.round(time*30))
      assert.equal(x.edges,saved.edges)
      assert.ok(Math.abs(x.correction_max_mm-pose.correction_max_mm)<.03)
      for(const kind of ['glb','araCPU']) {
        assert.ok(Math.abs(x[kind].stretch_max-pose[kind].stretch_max)<.004)
        assert.ok(Math.abs(x[kind].extra_vertical_mm-pose[kind].extra_vertical_mm)<.04)
      }
    }
    console.log('Medición',skin,cloth,time,x.glb.stretch_max,x.araCPU.stretch_max,x.correction_max_mm)
    return x
  }
  for (const [id,stamp] of [['040','0,40 s'],['070','0,70 s']]) {
    await page.click('nav a[href="#comparar"]')
    await page.click('a[href="#carrera-'+id+'"]')
    await page.waitForSelector('[data-clip=Run][aria-pressed=true]')
    assert.equal(await page.innerText('#stamp'),stamp)
    assert.equal(await page.getAttribute('#playback','aria-label'),'Reproducir')
    await shot('carrera-'+id)
    const before=await sampleSkirt()
    const time=Number(id)/100
    await page.click('#inspection summary')
    const fixed=await inspect('shared','glb',time)
    assert.equal(fixed.response,'baked')
    assert.equal(await page.isVisible('#joint-reading'),false)
    for(const mode of ['instant','fixed']){
      await pressed('[data-response='+mode+']')
      await page.waitForSelector('#sample[data-measurement]:visible')
      const r=JSON.parse(await page.getAttribute('#sample','data-measurement'))
      assert.deepEqual([r.response,r.time,r.clip,r.skin,r.cloth],[mode,time,'Run','shared','glb'])
      assert(r.angle>0 && r.angle<180)
      assert.equal(await page.innerText('#stamp'),stamp)
      assert.equal(await page.isVisible('#joint-reading'),true)
      if(mode==='instant')assert(r.angle<4.59,'La vuelta respeta el máximo de 0,08 rad')
      else {
        assert(r.angle>5)
        assert.ok(await changedPixels(before,await sampleSkirt())>.02,'el control fijo deja de acompañar la zancada')
      }
      console.log('Bajo',mode,time,r.angle,r.glb.stretch_max)
      if(id==='040')await shot('apoyo-'+mode)
    }
    await pressed('[data-response=baked]')
    assert.deepEqual(await inspect('shared','glb',time),fixed)
    assert.ok(await changedPixels(before,await sampleSkirt())<.001,'El cambio de curvas debe ser reversible')
    let previousEffect
    if(compareWeights) {
      assert.equal(await page.getAttribute('[data-skin=shared]','aria-pressed'),'true')
      await pressed('[data-skin=original]')
      assert.equal(await page.innerText('#stamp'),stamp)
      const control=await sampleSkirt()
      const original=await inspect('original','glb',time)
      assert.equal(await page.isVisible('#joint-study'),false)
      assert.ok(fixed.glb.stretch_max < original.glb.stretch_max)
      assert.ok(fixed.correction_max_mm < original.correction_max_mm)
      await shot('inicial-'+id)
      assert.ok(await changedPixels(before,control)>.05,'los pesos originales deben cambiar el dobladillo')
      await pressed('[data-cloth=ara]')
      const full=await sampleSkirt()
      previousEffect=await changedPixels(control,full)
      assert.ok(previousEffect>.01,'la corrección también debe aplicarse al original')
      await shot('inicial-ara-'+id)
      await pressed('[data-skin=shared]')
      const revised=await sampleSkirt()
      assert.ok(await changedPixels(full,revised)>.03,'los dos juegos de pesos difieren en Ara')
      assert.equal(await page.innerText('#stamp'),stamp)
      await pressed('[data-cloth=glb]')
      const again=await changedPixels(before,await sampleSkirt())
      assert.ok(again<.001,'la comparación debe ser reversible')
      console.log(stamp,'pesos',await changedPixels(before,control),'con Ara',await changedPixels(full,revised),'al restaurar',again)
    }
    await pressed('[data-cloth="ara"]')
    assert.equal(await page.innerText('#stamp'),stamp)
    const after=await sampleSkirt()
    const effect=await changedPixels(before,after)
    const corrected=await inspect('shared','ara',time)
    assert.deepEqual(corrected.glb,fixed.glb)
    assert.deepEqual(corrected.araCPU,fixed.araCPU)
    if(compareWeights)assert.ok(effect<previousEffect,'el GLB nuevo necesita menos corrección')
    await shot('ara-'+id)
    if(id==='040') {
      await pressed('[data-mode=clay]')
      await pressed('[data-mode=mesh]')
      await pressed('[data-mode=painted]')
    }
    await pressed('[data-cloth="glb"]')
    assert.equal(await page.innerText('#stamp'),stamp)
    const back=await changedPixels(before,await sampleSkirt())
    console.log(stamp,'cambio',effect,'al restaurar',back)
    assert.ok(back<.001,'volver al GLB debe restaurar la misma pose')
    if(id==='040') {
      await pressed('[data-step="0.7"]')
      await inspect('shared','glb',.7)
      await pressed('[data-step="0.4"]')
      await inspect('shared','glb',.4)
      // Check the data, since the parent alone would hide any stale reading.
      await page.click('nav a[href="#guia"]')
      await page.waitForSelector('#guia:visible')
      await page.waitForTimeout(180)
      assert.equal(await page.getAttribute('#sample','data-measurement'),null)
      await page.click('nav a[href="#modelo"]')
      assert.deepEqual(await inspect('shared','glb',time),fixed)
      // Headless Chromium can keep all tabs visible. Simulate a background tab.
      const hiddenReading=await page.evaluate(async ()=>{
        Object.defineProperty(document,'hidden',{configurable:true,value:true})
        try {
          document.dispatchEvent(new Event('visibilitychange'))
          await new Promise(resolve=>setTimeout(resolve,180))
          return document.querySelector('#sample').getAttribute('data-measurement')
        } finally {
          delete document.hidden
          document.dispatchEvent(new Event('visibilitychange'))
        }
      })
      assert.equal(hiddenReading,null)
      assert.deepEqual(await inspect('shared','glb',time),fixed)
    }
    await page.click('#inspection summary')
  }
  await page.click('#reset')
  if(compareWeights)await pressed('[data-skin=original]')
  await downloadModel('visor')
  for(const [w,h] of [[1280,720],[819,1060],[390,844],[320,710]]){
    await size(w,h)
    if(compareWeights)await pressed('[data-skin=shared]')
    if(w===390)await shot('movil')
    if(w===320 || w===1280){
      await page.click('#inspection summary')
      await pressed('[data-step="0.4"]')
      await pressed('[data-response=instant]')
      await page.waitForSelector('#joint-reading:visible')
      await size(w,h)
      await page.click('#inspection summary')
      await page.waitForSelector('[data-response=baked][aria-pressed=true]',{state:'attached'})
      await page.click('#reset')
    }
    for(const section of ['comparar','guia','modelo']){
      await page.click('nav [href="#'+section+'"]')
      await page.waitForSelector('#'+section+':visible')
      await size(w,h)
      if(w===1280 && section!=='modelo')await shot(section)
    }
  }
  assert.deepEqual(log,[])
  if(!quick){
    const files=await page.evaluate(()=>[...document.querySelectorAll('a[href],img[src]')].map(el=>el.getAttribute('href')??el.getAttribute('src')).filter(x=>!/^#|^[a-z]+:/i.test(x)))
    for(const path of new Set(files))await access(join(root,path))
    await page.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(i=>{i.loading='eager';return i.decode()})))
    assert.equal(await page.locator('img').evaluateAll(imgs=>imgs.every(i=>i.complete && i.naturalWidth>0)),true)
    assert.deepEqual(log,[])
  }
  assert.deepEqual(ext,[])
  console.log('OK. GLB idéntico, WebGL, clips, gestos, pestañas, descarga y tamaños de pantalla.')
} finally {await browser.close()}
