/** Plantilla del informe local. Cada SVG solo muestra un recorte del PNG de origen y sus marcas. */
const field = {
  separacion: 'Separación entre iris', desnivel: 'Desnivel entre iris', nivelOjo: 'Coronilla → iris',
  anchoAzul: 'Ancho azul del iris', ojoBoca: 'Iris → boca · Y', anchoBoca: 'Ancho de la línea labial',
  narizOjo: 'Punta nasal → iris · X', saliente: 'Flequillo por delante de nariz',
  ojoFlorX: 'Iris → flor · X', ojoFlorY: 'Iris → flor · Y', anchoFlor: 'Ancho rojo visible',
  cadenaX: 'Flor → gota · X', cadenaY: 'Flor → gota · Y', gotaEje: 'Gota → eje · X',
};
const swatches = { iris: 'Zona azul del iris', pelo: 'Coronilla', flor: 'Pétalos', gota: 'Gota' };
const number = n => n.toFixed(2).replace('.', ',');
function card(board, index, title) {
  const { axis, top, H, points:p } = board.views[index];
  const lines = [['lejano','iris'],['iris','boca'],['iris','centro'],['centro','gota'],['nariz','flequillo']];
  const marks = [];
  for(const [a,b] of lines) if(p[a] && p[b])
    marks.push(`<path d="M${p[a].x} ${p[a].y} L${p[b].x} ${p[b].y}"/>`);
  for(const [id,v] of Object.entries(p)) {
    if(id==='pelo' || id==='flor') {
      const [l,t,r,b] = id==='pelo' ? v.window : v.range;
      marks.push(`<rect x="${l}" y="${t}" width="${r-l}" height="${b-t}"/>`);
    } else {
      marks.push(`<circle cx="${v.x}" cy="${v.y}" r="${H*.012}"><title>${id} · ${number(v.x)}, ${number(v.y)} px</title></circle>`);
    }
  }
  return `<figure><figcaption>${title} <small>${H} px de altura</small></figcaption>
    <svg viewBox="${axis-H*.694} ${top-H*.025} ${H*1.388} ${H*1.246}" role="img" aria-label="${title}, ${board.views[index].name}">
    <image href="../${board.file}" width="${board.w}" height="${board.h}"/>
    <g fill="none" stroke="currentColor" stroke-width="${H*.003}">
    <path stroke-dasharray="${H*.017} ${H*.011}" d="M${axis-H*.66} ${top}h${H*1.32} M${axis-H*.66} ${top+H}h${H*1.32}"/>
    ${marks.join('')}</g></svg></figure>`;
}

function view(report,set,i) {
  const { boards } = report, a=boards[2*set], b=boards[2*set+1];
  const ref=a.views[i], model=b.views[i];
  const {difference,color}= (set ? report.bodies : report.portraits)[i];
  const geometry = Object.entries(field).filter(([key])=>key in difference).map(([key,label])=>{
    const {value, range}=difference[key];
    return `<tr><th>${label}</th><td>${number(ref.metrics[key])}</td><td>${number(model.metrics[key])}</td>
      <td>${value>0?'+':''}${number(value)}</td><td>${range ? range.map(number).join(' … ') : '—'}</td></tr>`;
  });
  const chip = ({rgb})=>`<td><i style="background:rgb(${rgb})"></i>#${rgb.map(c=>c.toString(16).padStart(2,'0')).join('')}</td>`;
  const palette=Object.entries(swatches).filter(([key])=>key in color).map(([key,label])=>
    `<tr><th>${label}</th>${chip(ref.colors[key])}${chip(model.colors[key])}<td>${number(color[key])}</td></tr>`);
  const edge = i===2 ? `<p><b>Contraste del perfil</b> · ${number(ref.colors.perfil.contrast)} → ${number(model.colors.perfil.contrast)} L*</p>` : '';
  const spread = ({ colors }) => number(colors.pelo.light[2] - colors.pelo.light[0]);
  return `<section class="s${set} v${i}"><div class="photos">${card(a,i,'Dibujo')}${card(b,i,'Modelo')}</div>
    <div><h2>${ref.name} · distancias</h2><p>Porcentaje de la altura de cabeza. X crece a la derecha, Y hacia abajo. Δ indica modelo menos dibujo.</p>
    <div class="scroll"><table><thead><tr><th>Rasgo</th><th>Dibujo</th><th>Modelo</th><th>Δ</th><th>Variación de Δ</th></tr></thead><tbody>${geometry.join('')}</tbody></table></div>
    <h2>Colores</h2><div class="scroll"><table><thead><tr><th>Muestra</th><th>Dibujo</th><th>Modelo</th><th>ΔE76</th></tr></thead><tbody>${palette.join('')}</tbody></table></div>
    <p><b>Contraste del pelo</b> · ${spread(ref)} → ${spread(model)} L* entre percentiles 10 y 90</p>${edge}
    <p>El ojo principal es el más cercano a la flor. El rectángulo superior muestra la zona de muestreo del cabello.</p></div></section>`;
}

export function page(report) {
  const choices=(name,labels)=>labels.map((text,i)=>`<label><input name="${name}" value="${i}" type="radio" ${i?'':'checked'}> ${text}</label>`).join('');
  const views=report.boards[0].views.map(v=>v.name);
  return `<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Aster · Puntos del rostro</title><style>
*{box-sizing:border-box}body{margin:0;background:#f6f4f0;color:#25243f;font:16px/1.45 system-ui,sans-serif}main{width:min(1510px,96%);margin:2rem auto}
a{color:#784058}header,form,.photos,figcaption{display:flex;justify-content:space-between;align-items:center;gap:.8rem}header,form{flex-wrap:wrap}
h1,h2{font-family:Georgia,serif;font-weight:500}h1{font-size:clamp(1.8rem,4vw,3rem);margin:0}h2{font-size:1.5rem;margin:.7rem 0}p,small{font-size:.89rem;color:#535268}
form{margin:1.4rem 0;background:#e9e6e1;border-radius:.6rem;padding:.5rem .8rem}fieldset{border:0;padding:0;margin:0;display:flex;gap:.35rem;flex-wrap:wrap}
label{padding:.38rem .54rem;border-radius:.34rem;cursor:pointer}label:has(:checked){background:#293048;color:white}input{accent-color:#996a39}
section{display:none;grid-template-columns:1.45fr 1fr;gap:2rem;align-items:start}
${[0,1].flatMap(s=>views.map((_,v)=>`form:has([name=s][value="${s}"]:checked):has([name=v][value="${v}"]:checked)~.s${s}.v${v}`)).join(',\n')}{display:grid}
form:not(:has(#marks:checked))~section svg g{display:none}.photos{position:sticky;top:.8rem}figure{margin:0;width:50%;background:white;box-shadow:0 2px 9px #28233610}
figcaption{padding:.6rem;font-weight:600;flex-wrap:wrap}svg{width:100%;display:block;color:#037572}figure+figure svg{color:#8b2449}circle{fill:#fff9}rect{stroke-dasharray:4 3}
.scroll{overflow:auto}table{width:100%;font-size:.86rem;font-variant-numeric:tabular-nums;border-collapse:collapse}
th,td{padding:.42rem;text-align:right;border-bottom:1px solid #d7d4db;white-space:nowrap}th:first-child{text-align:left}i{display:inline-block;width:.95rem;height:.95rem;vertical-align:middle;border-radius:50%;margin-right:.38rem}
@media(max-width:1030px){section{grid-template-columns:minmax(0,1fr);gap:.5rem}.photos{position:static}small{display:none}}
</style><main>
<header><h1>Aster · Puntos del rostro</h1><nav><a href="RASGOS.md">Método</a> · <a href="rasgos.json">Datos</a> · <a href="Comparar.html">Siluetas</a></nav></header>
<form><fieldset aria-label="Lámina">${choices('s',['Retrato','Figura completa'])}</fieldset>
<fieldset aria-label="Vista">${choices('v',views)}</fieldset><label><input id="marks" type="checkbox" checked> Marcas</label></form>
${[0,1].flatMap(s=>views.map((_,i)=>view(report,s,i))).join('\n')}
<p>Variación por umbral de color y altura de cabeza. Este intervalo describe sensibilidad de la medición. No estima un porcentaje de parecido.</p>
</main></html>\n`;
}
