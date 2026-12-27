/** node examples/atelier/diagnostico/rasgos.mjs [--check | --resumen [examples/atelier]]
 * Mediciones de color y posición en las dos láminas, sin renderizar ni modificar los PNG. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { page } from './panel-rasgos.mjs';

sharp.concurrency(1);
const dir = import.meta.dirname;
const [mode, root, ...extra] = process.argv.slice(2);
if (![undefined, '--check', '--resumen'].includes(mode) || (root && mode !== '--resumen') || extra.length)
  throw Error('Uso: node rasgos.mjs [--check | --resumen [examples/atelier]]');
const home = resolve(root ?? resolve(dir, '..'));
const names = ['Frente', 'Tres cuartos', 'Perfil', 'Espalda'];
// Calibración manual en píxeles de origen, x a derecha e y abajo. El marco no se estira.
// Eje X del cráneo, altura de coronilla y de mentón. Detrás se usa la altura frontal.
// Las semillas acotan la búsqueda local de iris junto a la flor, otro iris, boca,
// pétalos, estambres y gota. La última marca en el perfil es la punta de la nariz.
const sheets = [
  ['referencias/Rostro.png', 1312, 1199, [
    [377, 8, 423, [437,267], [310,270], [378,359], [519,160], [518,162], [545,419]],
    [957, 13, 413, [940,255], [841,275], [889,349], [1055,160], [1056,163], [1086,435]],
    [366, 581, 996, [234,837], null, [205,934], [346,740], [344,741], [368,1026], [164,884]],
    [957, 581, null, null, null, null, [775,743], null, [752,1016]]
  ]],
  ['modelo/rostro.png', 2560, 640, [
    [320, 35, 433, [381,290], [259,290], [320,373], [475,181], [489,178], [489,444]],
    [942, 35, 433, [897,290], [796,290], [836,373], [1026,181], [1038,178], [1058,444]],
    [1569, 35, 433, [1414,290], null, [1389,373], [1508,181], [1505,178], [1539,444], [1366,328]],
    [2240, 35, null, null, null, null, [2076,168], null, [2071,444]]
  ]],
  ['referencias/Aster.png', 1536, 1024, [
    [222, 7, 136, [240,88], [200,90], [221,118], [266,54], [266,55], [274,138]],
    [577, 8, 134, [574,84], [541,89], [558,115], [611,54], [611,55], [619,142]],
    [941, 6, 133, [897,86], null, [887,115], [931,53], [931,53], [939,141], [875,102]],
    [1293, 5, null, null, null, null, [1235,54], null, [1229,142]]
  ]],
  ['modelo/cuatro-vistas.png', 1893, 1160, [
    [236, 31, 183, [260,127], [213,127], [236,160], [295,86], [301,85], [301,187]],
    [703, 31, 183, [686,127], [647,127], [662,160], [735,86], [739,85], [747,187]],
    [1171, 31, 183, [1113,127], null, [1102,160], [1148,86], [1147,85], [1160,187], [1094,143]],
    [1656, 31, null, null, null, null, [1594,86], null, [1592,187]]
  ]],
];
const round = x => Number(x.toFixed(3));
const q = (v, f = 0.5) => v.sort((a,b) => a-b)[Math.round((v.length-1)*f)];
const lab = ([r,g,b]) => {
  const [R,G,B] = [r,g,b].map(v => v / 255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
  const f = x => x > (6/29)**3 ? Math.cbrt(x) : x * 841/108 + 4/29;
  const x = f((.4124564*R+.3575761*G+.1804375*B)/.95047);
  const y = f(.2126729*R+.7151522*G+.0721750*B);
  const z = f((.0193339*R+.119192*G+.9503041*B)/1.08883);
  return [116*y-16,500*(x-y),200*(y-z)];
};
const delta = (a,b) => Math.hypot(...a.map((v,i) => v - b[i]));
assert(Math.abs(lab([255,255,255])[0]-100) < .001 && delta(lab([0,0,0]), lab([0,0,0])) === 0);

function scan(img, panel, k) {
  const {data, w, h, plan, frontH} = img;
  const [axis, top, chin, iris, far, lips, flower, gold, drop, tip] = plan[panel];
  let nose = tip;
  const H = chin ? chin - top : frontH;
  const pixel = (x,y) => { const off = 3*(x+w*y); return [data[off],data[off+1],data[off+2]]; };
  const points = {}, colors = {}, metrics = {};
  function patch(label, xy, rx, ry, keep, color = false, minX = 0) {
    if (!xy) return;
    const [cx,cy] = xy;
    const window = [Math.max(minX,Math.floor(cx-rx*H)),Math.floor(cy-ry*H),Math.ceil(cx+rx*H),Math.ceil(cy+ry*H)];
    const xs = [], ys = [], rgb = [];
    for (let y=Math.max(0,window[1]);y<=Math.min(h-1,window[3]);y++)
      for (let x=Math.max(0,window[0]);x<=Math.min(w-1,window[2]);x++) {
        const p = pixel(x,y);
        if (!keep(...p)) continue;
        xs.push(x); ys.push(y);
        if (color && !k) rgb.push(p);
      }
    if (!xs.length) return;
    // Una traza de boca puede ser discontinua. Usar la mitad de los dos extremos visibles.
    const range = [q(xs,.005), q(ys,.005), q(xs,.995), q(ys,.995)];
    const mean = a => round(a.reduce((s,v) => s+v,0)/a.length);
    const x = label === 'boca' ? (range[0]+range[2])/2 : mean(xs);
    points[label] = {x, y: mean(ys), n:xs.length, range, window};
    if (rgb.length) {
      const median = [0,1,2].map(c => q(rgb.map(p => p[c])));
      const light = rgb.map(p => lab(p)[0]);
      colors[label] = {rgb:median, lab:lab(median).map(round), light:[.1,.5,.9].map(f => round(q(light,f)))};
    }
  }
  const blue = (r,g,b) => Math.min(g,b)-r > 11+4*k && b-g < 54 && g > 42;
  patch('iris',iris,.049,.047,blue,true);
  patch('lejano',far,.046,.047,blue);
  // De perfil, el borde rojizo de la mejilla se une a los labios en la ilustración.
  // Medir hacia dentro desde el contorno inferior, sin sumar toda esa diagonal a la boca.
  let lipEdge = 0;
  if (nose) {
    const boundary = [];
    for (let y=lips[1]+Math.ceil(.009*H); y<=lips[1]+Math.ceil(.019*H); y++)
      for (let x=Math.floor(lips[0]-.054*H); x<lips[0]+.025*H; x++) {
        const [r,g,b] = pixel(x,y);
        if (r-b > 21+2*k && g<240) { boundary.push(x); break; }
      }
    if (!boundary.length) throw Error('Revisar el contorno de la boca de perfil');
    lipEdge = q(boundary);
  }
  patch('boca',lips,nose ? .054 : .091,.019,(r,g,b)=> r-g>58+6*k && g<164-8*k && r-b>28 && r>79,false,lipEdge);
  patch('flor',flower,.223,.195,(r,g,b)=>r-g>50+7*k && g<109-7*k && b<133 && r-b>24,true);
  patch('centro',gold,.101,.083,(r,g,b)=>r>145+10*k && g>97+8*k && g-b>29 && r-b>62);
  patch('gota',drop,.041,.062,(r,g,b)=>Math.min(g,b)-r>32+6*k && g>52 && b-g<47,true);
  // Ventana interior de la coronilla. No usar la imagen completa, que mezcla fondos y prendas.
  patch('pelo',[axis,top+.185*H],.185,.084,(r,g,b)=>r-b<32 && b-g>-16,true);
  const width = label => points[label].range[2] - points[label].range[0] + 1;
  const metric = (key, length) => { metrics[key] = round(length*100/H); };
  const distance = (id,a,b,component) => {
    if (points[a] && points[b]) metric(id,points[a][component]-points[b][component]);
  };
  if (points.iris) {
    metric('nivelOjo',points.iris.y-top);
    metric('anchoAzul',width('iris'));
  }
  if (points.boca) metric('anchoBoca',width('boca'));
  if (points.flor) metric('anchoFlor',width('flor'));
  distance('separacion','iris','lejano','x');
  distance('desnivel','iris','lejano','y');
  distance('ojoBoca','boca','iris','y');
  distance('ojoFlorX','centro','iris','x');
  distance('ojoFlorY','centro','iris','y');
  distance('cadenaX','gota','centro','x');
  distance('cadenaY','gota','centro','y');
  if (nose) {
    const starts = [];
    for (let y=Math.round(tip[1]-.024*H);y<=tip[1]+.024*H;y++) {
      for (let x=Math.round(tip[0]-.047*H);x<=tip[0]+.047*H;x++) {
        const [r,g,b]=pixel(x,y), [R,G,B]=pixel(x+Math.round(.013*H),y);
        if (r-b > 14+3*k && g < 231 && R > 214 && G>162 && R-B>26) { starts.push([x,y]); break; }
      }
    }
    if (!starts.length) throw Error('Revisar la ventana del perfil');
    const left=Math.min(...starts.map(p=>p[0]));
    nose=[left,q(starts.filter(p=>p[0]<=left+1).map(p=>p[1]))];
    points.nariz = {x:nose[0],y:nose[1]};
    distance('narizOjo','iris','nariz','x');
    // Extremo anterior de los mechones violetas. Exigir dos píxeles contiguos para descartar ruido.
    const violet = ([r,g,b]) => b-g > 6+2*k && b-r > -14 && g<226-7*k;
    let xMin = w, yMin = 0;
    for (let y=Math.round(top+.45*H);y<=top+.68*H;y++)
      for (let x=Math.round(axis-.68*H);x<nose[0]+.18*H;x++)
        if(x<xMin && violet(pixel(x,y)) && violet(pixel(x+1,y))) { xMin=x;yMin=y; }
    if (xMin<w) {
      points.flequillo={x:xMin,y:yMin};
      metric('saliente',nose[0]-xMin);
    }
    // Contraste de la línea exterior sobre la mejilla, entre la nariz y la boca.
    const samples=[];
    for (let y=nose[1]+Math.ceil(.018*H);y<lips[1]-.025*H;y++) {
      const x0=nose[0]-Math.round(.025*H);
      for(let x=x0;x<nose[0]+.11*H;x++) {
        const [r,g,b]=pixel(x,y);
        if (r<219 || g<165 || r-b<24) continue;
        const ink=[];
        for(let i=x-Math.round(H*.011);i<=x+1;i++) ink.push(lab(pixel(i,y))[0]);
        const inside=lab(pixel(x+Math.round(H*.022),y))[0];
        samples.push(Math.max(0,inside-Math.min(...ink)));
        break;
      }
    }
    if (!k && samples.length) colors.perfil = {contrast:round(q(samples)),rows:samples.length};
  }
  if(panel===3 && points.gota) metric('gotaEje',axis-points.gota.x);
  return {axis, top, H, points, colors, metrics};
}

const boards=[];
for(const [file,w,h,plan] of sheets){
  const bytes=readFileSync(resolve(home,file));
  const {data,info}=await sharp(bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
  assert(info.width===w && info.height===h && info.channels===3,'Recalibrar la lámina '+file);
  const image={data,w,h,plan,frontH:plan[0][2]-plan[0][1]};
  const views=names.map((name,index)=>{
    const actual=scan(image,index,0);
    const variants=[-1,0,1].map(k=>k ? scan(image,index,k).metrics : actual.metrics);
    const margin=actual.H>300?2:1;
    for(const key of index===3 ? ['flor','gota'] : ['iris','boca','flor','centro','gota']) {
      if(!actual.points[key]) throw Error('Recalibrar '+file+' '+name+' '+key);
    }
    if(index<2 && !actual.points.lejano) throw Error('Revisar el segundo iris en '+file+' '+name);
    const limits={};
    for(const metric of Object.keys(actual.metrics)){
      if(!variants.every(v=>metric in v)) continue;
      const values=variants.flatMap(v=>[-1,1].map(s => v[metric]*actual.H/(actual.H+2*margin*s)));
      limits[metric]=[round(Math.min(...values)),round(Math.max(...values))];
    }
    return {name,...actual,limits};
  });
  boards.push({file,w,h,sha256:createHash('sha256').update(bytes).digest('hex'),views});
}
function compare(ref,model) {
  return ref.views.map((a,i)=>{
    const b=model.views[i], difference={}, color={};
    for(const key of Object.keys(a.metrics)) if(key in b.metrics) {
      const range=a.limits[key] && b.limits[key] ?
        [round(b.limits[key][0]-a.limits[key][1]),round(b.limits[key][1]-a.limits[key][0])] : null;
      difference[key]={value:round(b.metrics[key]-a.metrics[key]),range};
    }
    for(const key of Object.keys(a.colors)) if(a.colors[key].lab&&b.colors[key]?.lab)
      color[key]=round(delta(b.colors[key].lab,a.colors[key].lab));
    return {name:a.name,difference,color};
  });
}
const portraits=compare(boards[0],boards[1]);
const bodies=compare(boards[2],boards[3]);
// Modelo ortográfico. Ajustar la traslación aparente de los estambres respecto al iris
// cercano en las tres vistas. Los centros segmentados dependen también de oclusiones.
function projection(key, views) {
  const [a,b,d]=views.slice(0,3).map(v=>v.difference[key].value);
  const c=Math.cos(37*Math.PI/180), s=Math.sin(37*Math.PI/180);
  const err=b-c*a-s*d;
  const x=-a-c*err/2, z=-d-s*err/2;
  const rms=(a,b,d)=>round(Math.sqrt((a*a+b*b+d*d)/3));
  return {front:round(x),profile:round(z),oblique:round(c*x+s*z),rmsBefore:rms(a,b,d),rmsAfter:rms(a+x,b+c*x+s*z,d+z)};
}
const projectionTests=[portraits,bodies].map(v=>projection('ojoFlorX',v));
// Control positivo de proyección de dos desplazamientos conocidos sobre el eje horizontal.
const angle=37*Math.PI/180;
const check=projection('x',[4,4*Math.cos(angle)-2*Math.sin(angle),-2].map(value=>({difference:{x:{value}}})));
assert.equal(check.front,-4);
assert.equal(check.profile,2);
assert.equal(check.rmsAfter,0);
const report={boards,portraits,bodies,projectionTests};
const html=page(report);
assert.equal(html.match(/<section class=/g)?.length,8);
assert.equal(html.match(/<image href=/g)?.length,16);
assert(!/undefined|NaN|Infinity/.test(html));
for(const [file,data] of [['rasgos.json',JSON.stringify(report,null,2)+'\n'],['Rasgos.html',html]]) {
  const path=resolve(dir,file);
  if (mode === '--check') assert(readFileSync(path,'utf8')===data,'Regenerar '+file);
  else if (!mode) writeFileSync(path,data);
}
if (mode === '--resumen') {
  const summary = boards.map(({file,sha256,views:v},i)=>({
    file, sha256, irisFrontal:v[0].colors.iris.rgb, distanciaOjos:v[0].metrics.separacion,
    bocaFrontal:v[0].metrics.anchoBoca, bocaPerfil:v[2].metrics.anchoBoca, contrastePerfil:v[2].colors.perfil.contrast,
    narizOjo:v[2].metrics.narizOjo, saliente:v[2].metrics.saliente,
    anchoFlor:v.map(x=>x.metrics.anchoFlor), desnivelTresCuartos:v[1].metrics.desnivel,
    luzPelo:v[0].colors.pelo.light, ...(i%2 ? {
      deltaE76:(i===1 ? portraits : bodies).map(x=>x.color), errorFlorX:projectionTests[i>>1].rmsBefore,
    } : {}),
  }));
  console.log(JSON.stringify(summary,null,2));
} else {
  console.table(boards.map(({file,views:v})=>({
    file, irisFrontal:v[0].colors.iris.rgb.join(','), distanciaOjos:v[0].metrics.separacion,
    bocaPerfil:v[2].metrics.anchoBoca, contrastePerfil:v[2].colors.perfil.contrast,
  })));
}
