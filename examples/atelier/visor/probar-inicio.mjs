/** Exercise a fresh origin, a second body, an edit and a regular editor reload. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { editor } from './editar.mjs';

const server = await editor({port:5419,strictPort:false});
let browser;
try {
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({executablePath:process.env.CHROME || undefined,
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio']});
  const browserContext = await browser.newContext({serviceWorkers:'block',viewport:{width:1270,height:940}});
  const errors = [];
  await browserContext.route('**/*',r=>r.request().url().startsWith(base)||/^(data|blob):/.test(r.request().url())?r.continue():r.abort());
  const page = await browserContext.newPage();
  page.on('pageerror',err=>{errors.push(String(err)); console.log('Browser error',err.message.slice(0,240))});
  page.on('response',res=>{ if (res.status()>=400) errors.push(res.status()+' '+res.url().slice(0,160)); });
  page.on('console',ev=>{if (ev.type()==='error') console.log(ev.text().slice(0,208))});
  page.setDefaultTimeout(150000);
  const inspect = async (name,hair) => {
    await page.waitForFunction(()=>window.ara?.store.current || document.querySelector('body > p[role="alert"]'))
      .catch(async e=>{console.log(await page.evaluate(()=>document.body.innerText.slice(0,420))); throw e;});
    const details = await page.evaluate(()=>{
      if(!window.ara?.store.current) throw Error(document.body.innerText);
      const {current,params}=window.ara.store;
      const dress=current.mesh.materials.find(x=>x.name==='Dress');
      return [params.name,params.headStyle,params.animeHair,params.top,params.shoes,
        current.rig.bones.length,current.mesh.morphs.names.length,
        !!(dress?.swingHem && dress.sharedHem && dress.unlit)];
    });
    assert.deepEqual(details,[name,'anime',hair,'aster/uniforme','aster/botines',89,34,true]);
    assert.equal(new URL(page.url()).search,'');
    console.log('Editor',details.join(' · '));
  };
  for (const [name,hair] of [['Atelier','windswept'],['Lirio','crop']]) {
    await page.goto(base+'app/?atelier='+name+'#demo',{waitUntil:'domcontentloaded'});
    await inspect(name,hair);
  }
  // Changing the recipe must remove the initial share link, just as in the main app.
  await page.evaluate(()=>{window.ara.store.set({animeHair:'bob'});});
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('3dgen.human')).animeHair==='bob');
  assert(!new URLSearchParams(new URL(page.url()).hash.slice(1)).has('c'));
  await page.reload({waitUntil:'domcontentloaded'});
  await inspect('Lirio','bob');
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  await server.close();
}
