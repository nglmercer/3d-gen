/** Exercise the real wardrobe and worker. Always run from the repository root. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const root = dirname(import.meta.dirname);
const out = resolve(process.env.ASTER_SHOTS ?? join(root,'vistas'));
await mkdir(out,{recursive:true});
const temp = await mkdtemp(join(tmpdir(),'aster-editor-'));
const config = {logLevel:'error', configLoader:'runner', cacheDir:'out/atelier-vite',
  build:{outDir:'out/atelier-app'}, preview:{host:'127.0.0.1',port:4418,open:false}};
if (!process.argv.includes('--no-build')) await build(config);
const srv = await preview(config);
let browser, page;
const errors = [];
try {
  const home = srv.resolvedUrls.local[0];
  browser = await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio']});
  const ctx = await browser.newContext({
    viewport:{width:1330,height:916}, deviceScaleFactor:1, acceptDownloads:true, serviceWorkers:'block',
  });
  await ctx.route('**/*',r=>r.request().url().startsWith(home)||/^(data|blob):/.test(r.request().url())?r.continue():r.abort());
  page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',ev=>{if (ev.type()==='error') console.log('console',ev.text().slice(0,217))});
  await page.goto(home+'app/#demo&clip=idle',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.ara?.store?.current?.mesh && document.querySelector('#stats').textContent);
  const shot = async name=>{
    await page.waitForTimeout(500);
    await page.screenshot({path:join(out,name+'.png')});
  };
  const brief = () => page.evaluate(()=>{
    const {current,params} = window.ara.store;
    return {
      name:params.name, head:params.headStyle, outfit:params.top,
      illustrated:params.animeProportions, hair:params.animeHair,
      materials:current.mesh.materials.map(m=>m.name+(m.unlit?'*':'')),
      moving:current.mesh.materials.some(m=>m.name==='Dress' && m.sharedHem && m.swingHem),
      joints:current.rig?.bones.length, targets:current.mesh.morphs?.names.length,
    };
  });
  const open = async (file,name) => {
    await page.evaluate(()=>{ window.previousMesh = window.ara.store.current.mesh; });
    await page.setInputFiles('#character-settings-file', file);
    await page.waitForFunction(name=>{
      const status = document.querySelector('#character-file-status').textContent;
      const {current,params} = window.ara.store;
      return params.name===name && status.includes('Opened '+name) && current.mesh && current.mesh!==window.previousMesh &&
        !document.querySelector('#status').classList.contains('show');
    }, name);
  };
  const waitClothes = async () => {
    await page.waitForFunction(()=>window.ara?.store?.current?.mesh.materials.some(m=>m.name==='Dress' && m.swingHem));
    const v = await brief();
    for (const key of ['Camellia face*','Camellia hair*','Dress*','Shoes*']) assert(v.materials.includes(key), key);
    assert(v.moving);
    assert.equal(v.joints,89);
    assert.equal(v.targets,34);
    console.log(v.name,v.hair,v.illustrated,v.joints,v.targets);
    return v;
  };
  const showHair = async () => {
    await page.locator('#quick [data-step="hair"]').first().evaluate(el=>{
      const panel=document.querySelector('#panel'),header=document.querySelector('#panel header');
      panel.scrollTop+=el.getBoundingClientRect().top-header.getBoundingClientRect().bottom-8;
    });
  };
  await open(join(root,'../anime/aster.params.json'),'Aster');
  await page.waitForFunction(()=>window.ara.store.current.mesh.materials.some(m=>m.name==='Camellia face'));
  await page.locator('#face').check();
  await showHair();
  await shot('ara-anime');
  await page.locator('#quick [data-k="headStyle:human"]').click();
  await page.waitForFunction(()=>!window.ara.store.current.mesh.materials.some(m=>m.name.startsWith('Camellia')));
  await showHair();
  await shot('ara-humano');
  await page.locator('#face').uncheck();
  await page.locator('.mode-switch button').filter({hasText:'Detailed'}).click();
  const clothes = page.locator('#controls .clothing-packs');
  await clothes.evaluate(el=>el.scrollIntoView({block:'center'}));
  await shot('ara-ropa');
  await clothes.click();
  await page.waitForSelector('#packs-dialog[open]');
  await page.setInputFiles('#packs-dialog [data-r=file]',join(root,'pack/Aster.ara-pack.json'));
  await page.waitForSelector('#packs-dialog [data-r=status].ok');
  console.log(await page.locator('#packs-dialog [data-r=status]').textContent());
  await shot('ara-pack');
  await page.locator('#packs-dialog [data-r=close]').click();
  await page.locator('.mode-switch button').filter({hasText:'Quick'}).click();
  await open(join(root,'modelo/Atelier.params.json'),'Atelier');
  const original = await waitClothes();
  await showHair();
  await shot('ara-atelier');
  await page.locator('#face').check();
  await shot('ara-detalle');
  await page.locator('#face').uncheck();
  const saved = join(temp,'saved.params.json');
  const download = page.waitForEvent('download');
  await page.locator('#save-character').click();
  await (await download).saveAs(saved);
  const {params} = JSON.parse(await readFile(saved,'utf8'));
  console.log('Character settings saved.');
  assert.equal(params.animeHair,original.hair);
  assert.equal(params.animeProportions,original.illustrated);
  assert.equal(params.top,'aster/uniforme');
  for (const [id,name] of [['walk','Walk'],['run','Run'],['wave','Wave'],['idle','Idle']]) {
    await page.locator('.anim-browse').click();
    await page.locator('.anim-search').fill(name);
    await page.locator('.anim-clip[data-id="'+id+'"]').click();
    // The browse label stays at "All animations" for the quick clips.
    // Both the quick and full lists follow the same active id.
    await page.waitForFunction(key=>document.querySelector('.anim-clip.on')?.dataset.id===key &&
      !document.querySelector('#anim-bar').hasAttribute('aria-busy'), id);
    await page.locator('.anim-close').click();
    console.log(name,'OK');
  }
  await open(join(root,'modelo/Lirio.params.json'),'Lirio');
  await waitClothes();
  await shot('ara-lirio');
  await open(saved,'Atelier');
  await page.waitForFunction(()=>window.ara.store.current.mesh.materials.some(m=>m.name==='Camellia face'));
  assert.deepEqual(await waitClothes(), original);
  await page.reload({waitUntil:'domcontentloaded'});
  assert.deepEqual(await waitClothes(), original);
  assert.deepEqual(errors,[]);
  console.log('OK. Pack, both recipes, four stock clips, settings file and reload.');
} catch (e) {
  if(page){
    await page.screenshot({path:join(out,'ui-error.png'),timeout:10000}).catch(()=>{});
    console.log('status',await page.evaluate(()=>['#stats','#status','#character-file-status','#packs-dialog [data-r=status]']
      .map(q=>document.querySelector(q)?.textContent??'-')).catch(()=>'?'),errors);
  }
  throw e;
} finally {
  if (browser) await browser.close();
  await srv.close();
}
