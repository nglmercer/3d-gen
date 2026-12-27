import { readMotionProfile } from '../../../packages/secondary-motion/avatar.mjs';
import type { AvatarMetadata } from '../../export/vrm';
import type { AvatarStyleProfile, AvatarStyle } from '../../export/avatar-style';
import { exportGarmentVRM } from '../../../packages/secondary-motion/vrm-garment.mjs';
import { describeRig } from './native';
import type { Job } from './convert';
import { fresh, lengths, readRecipe, strengths, tints, type Part, type Recipe } from './recipe';
import type { ContactFrame, Garment } from '../../../packages/secondary-motion/live-contact.mjs';
import { createPreview, movements, type Detail } from './preview';
import { connectLocal, startCamera } from './tracking';
import css from './lab.css?inline';

export interface Source {
  label: string;
  meta: AvatarMetadata;
  native?: boolean;
  styleProfile?: AvatarStyleProfile;
  load(): Promise<Uint8Array>;
}

type Options = {
  sources: Source[];
  worker: () => Worker;
  cameraUrl: string;
  standalone?: boolean;
  spanish?: boolean;
};

function save(data: Uint8Array, name: string, mime: string) {
  const url = URL.createObjectURL(new Blob([data.slice()], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 45000);
}

export function openLab(options: Options) {
  const { standalone } = options;
  const sources = [...options.sources];
  const es = options.spanish;
  const t = (en: string, spanish: string) => es ? spanish : en;
  const host = document.createElement('dialog');
  host.id = 'ara-avatar-lab';
  host.setAttribute('aria-label', 'Avatar Lab');
  host.style.cssText = 'padding:0;border:0;width:100%;height:100dvh;max-width:none;max-height:none;margin:0;overflow:hidden;background:#f8f6f4;color:#26232d;border-radius:0';
  const surface = document.createElement('div');
  host.append(surface);
  const root = surface.attachShadow({ mode: 'open' });
  // Only fixed UI strings in this template. All model data is assigned as text or form values.
  root.innerHTML = `<style>${css}</style>
    <header>
      <div class="brand"><svg viewBox="0 0 30 34" width="27" height="32" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m15 2 13 13-13 13L2 15Z M8 6l7 4 7-4M15 28v5"/><path d="M15 8Q15 15 9 15Q15 15 15 22Q15 15 21 15Q15 15 15 8" fill="currentColor"/></svg><strong>${standalone && !sources[0].native ? 'Lantern' : 'Ara'}</strong><span>Avatar Lab</span></div>
      <div class="tools">
        <button id="open">${t('Open VRM','Abrir VRM')}</button><input hidden id="avatar" type="file" accept=".vrm">
        <button id="glb" disabled>GLB ↓</button><button id="vrm" class="primary" disabled><span>${t('Download','Descargar')} </span>VRM ↓</button>
        ${standalone ? '' : '<button id="close" aria-label="'+t('Close','Cerrar')+'">×</button>'}
      </div>
    </header>
    <main>
      <article>
        <div class="bar">
          <div class="group" id="frame"></div>
          <div class="group" id="zoom"><button title="${t('Zoom out','Alejar')}">−</button><button title="${t('Zoom in','Acercar')}">+</button><button title="${t('Reset camera','Restaurar cámara')}">↺</button></div>
        </div>
        <canvas aria-label="3D" tabindex="0"></canvas>
        <div class="bar lower"><div class="group" id="angles"></div></div>
        <div class="loading" role="status" id="loading">${t('Preparing avatar…','Preparando el avatar…')}</div>
      </article>
      <aside>
        <div class="kicker">VRM 1.0 &nbsp; / &nbsp; ${t('Character','Personaje')}</div>
        <div class="name"><h1></h1><i aria-hidden="true">✦</i></div>
        <div id="variants" class="choices"></div>
        <div class="summary"><span id="stats"></span><button id="play" aria-pressed="false">▷ ${t('Test motion','Probar movimiento')}</button></div>
        <nav id="tabs"></nav>
        <section id="look">
          <h2>${t('Hair','Cabello')}</h2><div id="cut"></div>
          <h2>${t('Palette','Paleta')}</h2><div id="colors"></div>
          <label class="check"><input id="earrings" type="checkbox" checked>${t('Show earrings','Mostrar pendientes')}</label>
          <p id="design-info">${t('Colours use the pack’s material layout. Earring controls require the Lantern atlas.','Los colores dependen de los materiales del paquete. Los pendientes requieren el atlas de Lantern.')}</p>
        </section>
        <section id="motion" hidden>
          <div class="choices" id="gaits"></div>
          <div class="timeline">
            <output id="clock">0,00 s</output>
            <button id="next">${t('+1 frame','+1 fotograma')}</button>
            <button id="rest">↺ ${t('Rest pose','Reposo')}</button>
          </div>
          <div class="choices" id="detail"></div>
          <div id="contacts" hidden>
            <div class="contact-title">
              <strong>${t('Cloth self-contact','Autocolisión de ropa')}</strong>
              <button id="collision" role="switch" aria-checked="true" aria-label="${t('Cloth self-contact','Autocolisión de ropa')}"></button>
            </div>
            <table>
              <thead><tr><th>${t('Region','Zona')}</th><th>${t('Input','Antes')}</th><th>${t('Shown','Vista')}</th><th>${t('Offset','Ajuste')}</th></tr></thead>
              <tbody id="pairs"></tbody>
            </table>
            <div class="contact-foot">
              <button id="force" aria-pressed="false">${t('Force fold','Forzar pliegue')}</button>
              <span>${t('Solver','Cálculo')} <output id="cost"></output></span>
            </div>
            <details><summary>${t('What is measured?','¿Qué se mide?')}</summary>
              <p>${t('Pairs closer than the simulation thickness before and after correction. Offset includes fitted body contact. Pause to compare the exact same frame. Force fold adds an artificial test load.', 'Pares por debajo del espesor de la malla de simulación en la entrada y en la vista. El ajuste incluye el contacto con el cuerpo cuando está configurado. Pausa para comparar el mismo fotograma. Forzar pliegue añade presión artificial.')}</p>
            </details>
          </div>
          <p id="contact-note"></p>
          <label class="check" id="stride" hidden><input id="step" type="checkbox">${t('Include short steps in test motion','Añadir pasos cortos al movimiento')}</label>
          <label class="check" id="isolate" hidden><input id="clear-hood" type="checkbox" checked>${t('Hide back hair in this view','Ocultar pelo trasero en esta vista')}</label>
          <h2>${t('Movement by region','Movimiento por zona')}</h2><div id="zones"></div><div id="rig"></div>
          <h2>${t('Spring response','Respuesta de los resortes')}</h2><div id="tune"></div>
          <div class="choices" id="presets"></div>
          <div class="track" id="profile-tools">
            <button id="import-profile">${t('Open region profile','Abrir perfil de zonas')}</button>
            <button id="auto-profile">${t('Automatic','Automático')}</button>
            <input id="profile" type="file" accept=".json,application/json" hidden>
          </div>
          <p id="profile-status"></p>
          <p>${t('Zero removes the region’s springs. Use Export for the optional cloth profile. The regular VRM retains spring motion.','El valor cero quita los resortes de esa zona. En Exportar puedes incluir el perfil de tela. El VRM normal conserva los resortes.')}</p>
        </section>
        <section id="face" hidden>
          <h2>${t('Expressions','Expresiones')}</h2><div id="mood" class="choices"></div>
          <h2>${t('Vowels','Vocales')}</h2><div id="mouth" class="choices"></div>
          <h2>${t('Live tracking','Seguimiento en vivo')}</h2>
          <div class="track"><button id="camera">${t('Use camera','Usar cámara')}</button><button id="socket">${t('Connect local','Conectar local')}</button><button id="stop" hidden>${t('Stop tracking','Detener seguimiento')}</button></div>
          <label class="field" id="port-row">${t('Local port','Puerto local')}<input type="number" min="1" max="65535" id="port" value="8765"></label>
          <p id="tracking" role="status"></p>
          <p>${t('The camera runs on this device only. Local mode receives expression weights from 127.0.0.1. No audio is requested.','La cámara se procesa en este dispositivo. El modo local recibe gestos de 127.0.0.1. No se solicita audio.')}</p>
        </section>
        <section id="files" hidden>
          <h2>${t('VRM credits','Créditos del VRM')}</h2>
          <label class="field">${t('Name','Nombre')}<input maxlength="80" id="title" required></label>
          <label class="field">${t('Author','Autor')}<input maxlength="80" id="author" required></label>
          <p id="credits">${t('Use your own author credit. The rigged GLB keeps the style. Download the VRM for spring physics and expression presets. Both use a neutral T-pose.','Revisa la autoría antes de exportar. El GLB conserva el diseño. El VRM añade resortes y expresiones. Los dos usan una pose T neutra.')}</p>
          <div id="cloth-export" hidden>
            <h2>${t('Cloth contact','Contacto de tela')}</h2>
            <button id="cloth-vrm" class="primary" disabled>${t('Download VRM with cloth profile','Descargar VRM con perfil de tela')} ↓</button>
            <p>${t('Includes springs for VRM 1.0 players. Garment self-contact requires the Ara Cloth integration. Test poses and forced folds are excluded.', 'Incluye resortes para visores VRM 1.0. La autocolisión de ropa requiere el complemento Ara Cloth. Las poses de prueba y la presión artificial quedan fuera del archivo.')}</p>
          </div>
          <h2>${t('Style settings','Ajustes de estilo')}</h2>
          <div class="track"><button id="save">${t('Save JSON','Guardar JSON')}</button><button id="load">${t('Open JSON','Abrir JSON')}</button><input hidden id="json" type="file" accept="application/json,.json"></div>
          <p>${t('Settings contain only hair, colour and physics values. Use the same base character when reloading.','El archivo guarda cabello, colores y física. Cárgalo sobre el mismo personaje base.')}</p>
        </section>
        <div class="bottom"><button id="reset">↺ ${t('Reset style and motion','Restaurar estilo y física')}</button></div>
        <p id="error" role="alert"></p>
      </aside>
    </main>`;
  const get = <E extends HTMLElement = HTMLElement>(id: string) => root.getElementById(id) as E;
  const input = (id: string) => get<HTMLInputElement>(id);
  const btn = (id: string) => get<HTMLButtonElement>(id);
  const loading = get('loading'), error = get('error'), canvas = root.querySelector('canvas')!;
  document.body.append(host);
  host.showModal();
  let view: ReturnType<typeof createPreview>, worker: Worker;
  try {
    worker = options.worker();
    try { view = createPreview(canvas, inspect); }
    catch (err) { worker.terminate(); throw err; }
  } catch (err) {
    host.remove();
    throw err;
  }
  // Only the source changes when switching bodies. Reuse pending exports during rapid edits.
  const bases = new Map<number, Promise<Uint8Array>>();
  function neutral(index: number) {
    if (!bases.has(index)) {
      bases.set(index, sources[index].load().catch(e => { bases.delete(index); throw e; }));
    }
    return bases.get(index)!;
  }
  let failed = false, importing = 0;
  let active = 0, version = 0, busy = false, closed = false, timer = 0, needsBase = true;
  let files: { glb: Uint8Array; vrm: Uint8Array } | undefined;
  let tracking: AbortController | undefined;
  const recipes = sources.map(fresh), metadata = sources.map(s => ({...s.meta}));
  const rigs = new Map<number, ReturnType<typeof describeRig>>();
  const supports = new Map<number, Record<keyof AvatarStyle, boolean>>();
  const creditInfo = get('credits').textContent;
  const designInfo = get('design-info').textContent;
  const change = (showBusy = true) => {
    if (failed || closed) return;
    version++;
    files = undefined;
    btn('cloth-vrm').disabled = true;
    get('cloth-export').hidden = true;
    error.textContent = '';
    btn('vrm').disabled = btn('glb').disabled = true;
    loading.hidden = !showBusy;
    loading.textContent = t('Preparing avatar…','Preparando el avatar…');
    clearTimeout(timer);
    timer = window.setTimeout(build, showBusy ? 0 : 145);
  };
  const fail = (message: string) => {
    loading.hidden = true;
    error.textContent = message;
    error.scrollIntoView({ block: 'nearest' });
  };
  const done = (id: number) => {
    busy = false;
    if (!closed && id !== version) { clearTimeout(timer); void build(); }
  };
  async function build() {
    if (busy || closed || failed) return;
    const id = version, meta = metadata[active];
    if (!meta.name.trim() || !meta.author.trim()) { fail(t('Name and author are required.','Completa el nombre y el autor.')); return; }
    busy = true;
    try {
      const base = needsBase ? (await neutral(active)).slice() : undefined;
      if (id !== version || closed) { done(id); return; }
      const { native, styleProfile } = sources[active];
      if (base && native && !rigs.has(active)) {
        const rig = describeRig(base);
        rigs.set(active, rig);
        Object.assign(meta, { name: rig.name, author: rig.author });
        refresh();
      }
      const job: Job = { id, base, recipe: recipes[active], meta, native, styleProfile };
      worker.postMessage(job, base ? [base.buffer] : []);
      needsBase = false;
    } catch (e) {
      if (!closed && id === version) fail(String(e));
      done(id);
    }
  }
  worker.onmessage = async ({ data }) => {
    const { id, glb, vrm } = data;
    try {
      if (closed || id !== version) return;
      if (data.error) throw Error(data.error);
      const count = await view.load(vrm, () => id === version && !closed);
      if (closed || id !== version) return;
      showIsolation();
      if (data.support) {
        supports.set(active, data.support);
        showSupport();
      }
      get('stats').textContent = count + t(' spring chains', ' cadenas de resortes');
      files = { glb, vrm };
      get('cloth-export').hidden = btn('cloth-vrm').disabled = !view.clothProfile();
      loading.hidden = true;
      btn('vrm').disabled = btn('glb').disabled = false;
    } catch (e) { if (!closed && id === version) fail(String(e)); }
    finally { done(id); }
  };
  worker.onerror = e => {
    if (closed) return;
    failed = true; version++;
    clearTimeout(timer);
    worker.terminate();
    stop();
    btn('vrm').disabled = btn('glb').disabled = true;
    fail(e.message || t('Could not start the editor. Reopen it to retry.', 'No se pudo iniciar el editor. Vuelve a abrirlo.'));
  };
  const select = (id: string, i: number) => [...get(id).children].forEach((b,j) => b.setAttribute('aria-pressed', String(i === j)));
  function choices(id: string, names: string[], on: (index: number) => void, initial = 0) {
    for (const [i, name] of names.entries()) {
      const b = document.createElement('button');
      b.textContent = name;
      b.onclick = () => { select(id, i); on(i); };
      get(id).append(b);
    }
    select(id, initial);
  }
  function showSupport() {
    const support = supports.get(active);
    for (const key of [...lengths, ...tints]) input(key).parentElement!.hidden = !!support && !support[key];
    input('earrings').parentElement!.hidden = !!support && !support.accessories;
    get('cut').previousElementSibling!.toggleAttribute('hidden', !!support && !support.fringe);
    get('colors').previousElementSibling!.toggleAttribute('hidden', !!support && !tints.some(k => support[k]));
    get('design-info').textContent = sources[active].native ?
      t('Only controls supported by this model are shown. You can inspect its rig in Physics.',
        'Se muestran los ajustes compatibles con este modelo. Puedes revisar sus resortes en Física.') : designInfo;
  }
  function refresh() {
    const { style, motion } = recipes[active], meta = metadata[active];
    root.querySelector('h1')!.textContent = meta.name;
    showSupport();
    const native = !!sources[active].native;
    input('title').readOnly = input('author').readOnly = native;
    get('credits').textContent = native ?
      t('Authored credits and permissions are preserved. Download VRM for expressions and springs.',
        'Se conservan los créditos y permisos originales. Descarga el VRM para mantener las expresiones y los resortes.') : creditInfo;
    input('title').value = meta.name;
    input('author').value = meta.author;
    for (const k of lengths) input(k).value = String(style[k] ?? 0);
    for (const k of strengths) input(k).value = String(motion[k]);
    for (const k of [...lengths, ...strengths]) updateNumber(k);
    for (const [i,k] of tints.entries()) {
      input(k).value = style[k] ?? ['#996b85','#ac8a46','#43536d','#2c967e'][i];
      btn(k+'-undo').disabled = !style[k];
    }
    input('earrings').checked = style.accessories !== false;
    select('presets', -1);
    refreshRig(native);
    const profile = recipes[active].profile;
    btn('auto-profile').disabled = !profile;
    if (!native) get('profile-status').textContent = profile ? profile.regions.length + t(' custom regions', ' zonas personalizadas') : '';
  }
  function switchTo(index: number, reload = false) {
    if (active === index && !reload) return;
    active = index;
    view.step(false);
    input('step').checked = false;
    if (forced) forceFold(false);
    get('contacts').hidden = true;
    needsBase = true;
    focus = undefined; showIsolation();
    view.frame(full);
    view.angle(0);
    select('frame', Number(full));
    select('angles', 0);
    refresh(); change();
  }
  function variants() {
    get('variants').replaceChildren();
    if (sources.length > 1) choices('variants', sources.map(s => s.label), switchTo, active);
  }
  variants();
  choices('tabs', [t('Design','Diseño'),t('Physics','Física'),t('Face','Rostro'),t('Export','Exportar')], i => {
    if (i !== 2 && tracking) stop();
    ['look','motion','face','files'].forEach((id, j) => get(id).hidden = i !== j);
  });
  let full = false, focus: Detail | undefined;
  function showIsolation() {
    get('isolate').hidden = focus !== 'hood' || !view.canClearHood();
  }
  input('step').onchange = () => {
    view.step(input('step').checked);
    if (input('step').checked && btn('play').getAttribute('aria-pressed') !== 'true') play(true);
  };
  input('clear-hood').onchange = () => view.clearHood(input('clear-hood').checked);
  function frame(body: boolean) {
    full = body; focus = undefined; showIsolation();
    select('detail', -1); select('frame', Number(body)); view.frame(body);
  }
  choices('frame', [t('Face','Rostro'), t('Body','Cuerpo')], i => frame(!!i));
  choices('angles', [t('Front','Frente'), t('¾ view','Tres cuartos'),t('Side','Perfil'), t('Back','Atrás'),t('Top','Cenital')], i => {
    view.angle([0, .76, 1.57, Math.PI, 0][i], i === 4 ? 1.53 : 0);
  });
  canvas.addEventListener('orbit', () => select('angles', -1));
  [...get('zoom').children].forEach((b,i) => b.addEventListener('click', () => {
    if (i < 2) view.scale(i ? 1.16 : .86);
    else { frame(full); view.angle(0); select('angles',0); }
  }));
  function updateNumber(id: string) {
    input(id).nextElementSibling!.textContent = String(Math.round(input(id).valueAsNumber * 100));
  }
  function slider(parent: string, key: string, name: string, min: number, apply: (n: number) => void) {
    const group = document.createElement('label'), control = document.createElement('input');
    Object.assign(control, { type: 'range', id: key, min, max: 1, step: .01 });
    control.setAttribute('aria-label', name);
    group.append(name, control, document.createElement('output'));
    get(parent).append(group);
    control.oninput = () => { apply(control.valueAsNumber); updateNumber(key); change(false); };
  }
  const partNames: Record<Part, string> = {
    hair: t('Hair','Cabello'), hood: t('Hood','Capucha'), cord: t('Drawstrings','Cordones'),
    cordLeft: t('Left string','Cordón izq.'), cordRight: t('Right string','Cordón der.'),
    skirt: t('Skirt','Falda'), cape: t('Cape','Capa'), accessory: t('Accessories','Accesorios'), other: t('Other','Otros'),
  };
  function refreshRig(native: boolean) {
    const parts = rigs.get(active)?.parts ?? [];
    get('stride').hidden = movement !== 0 || !parts.includes('skirt');
    get('zones').hidden = get('profile-tools').hidden = native;
    const empty = native && !parts.length;
    for (const key of ['rig','tune','presets']) get(key).hidden = empty;
    for (const h of get('motion').querySelectorAll('h2')) h.hidden = empty;
    get('rig').replaceChildren();
    get('detail').replaceChildren();
    if (!native) return;
    const shortcuts = (['hair','hood','cord','skirt'] as Detail[]).filter(d =>
      parts.some(p => d === 'cord' ? p.startsWith('cord') : p === d));
    choices('detail', shortcuts.map(p => partNames[p]), index => {
      focus = shortcuts[index];
      view.focus(focus); showIsolation();
      select('frame', -1);
      select('angles', focus === 'hood' || focus === 'hair' ? 3 : 0);
    }, focus ? shortcuts.indexOf(focus) : -1);
    for (const key of parts) {
      const id = 'part-' + key;
      slider('rig', id, partNames[key], 0, value => {
        (recipes[active].parts ??= {})[key] = value;
        select('presets', -1);
      });
      input(id).value = String(recipes[active].parts?.[key] ?? 1);
      updateNumber(id);
    }
    get('profile-status').textContent = empty ?
      t('No spring chains in this VRM.', 'Este VRM no contiene resortes.') :
      t('Natural uses the original springs. Select a region above to inspect it.',
        'Natural recupera los resortes originales. Elige una zona arriba para verla de cerca.');
  }
  lengths.forEach((key,i) => slider('cut',key,
    (es ? ['Flequillo','Laterales','Largo trasero','Volumen','Dirección'] : ['Fringe','Side length','Back length','Volume','Sweep'])[i],
    -1, value => recipes[active].style[key] = value));
  strengths.forEach((key,i) => slider(i < 3 ? 'zones':'tune',key,
    (es ? ['Cabello','Accesorios','Ropa','Rigidez','Amortiguación','Gravedad'] : ['Hair','Accessories','Clothing','Stiffness','Drag','Gravity'])[i],
    0, value => { recipes[active].motion[key] = value; select('presets', -1); }));
  choices('presets',[t('Off','Sin física'),t('Natural','Natural'),t('Soft','Suave')], i => {
    const m = fresh().motion;
    if (!i) m.hair = m.accessories = m.cloth = 0;
    if (i === 2) Object.assign(m, { stiffness: .26, drag: .31, cloth: .65 });
    if (sources[active].native) {
      delete recipes[active].parts;
      if (!i) recipes[active].parts = Object.fromEntries((rigs.get(active)?.parts ?? []).map(p => [p, 0]));
    }
    recipes[active].motion = m;
    refresh(); select('presets',i); change(false);
  }, -1);
  const labels = es ? ['Cabello','Iris','Ropa','Pendientes'] : ['Hair','Iris','Clothing','Earrings'];
  tints.forEach((key,i) => {
    const row = document.createElement('div'), c = document.createElement('input'), undo = document.createElement('button');
    c.id = key; c.type = 'color'; c.setAttribute('aria-label', labels[i]);
    undo.id = key + '-undo'; undo.textContent = '↺'; undo.title = t('Original colour','Color original');
    c.oninput = () => { recipes[active].style[key] = c.value; undo.disabled = false; change(false); };
    undo.onclick = () => { delete recipes[active].style[key]; refresh(); change(false); };
    row.append(labels[i], c, undo); get('colors').append(row);
  });
  input('earrings').onchange = () => { recipes[active].style.accessories = input('earrings').checked; change(false); };
  btn('reset').onclick = () => { recipes[active] = fresh(); refresh(); change(false); };
  const play = (enabled: boolean) => {
    view.animate(enabled);
    btn('play').setAttribute('aria-pressed', String(enabled));
    btn('play').textContent = enabled ? 'Ⅱ ' + t('Pause','Pausar') : '▷ ' + t('Test motion','Probar movimiento');
  };
  btn('play').onclick = () => play(btn('play').getAttribute('aria-pressed') !== 'true');
  let movement = 0, solving = true, forced = false;
  let lastContact: ContactFrame | null = null, tick = 0;
  const zoneTitles: Record<Garment, string> = { hood: partNames.hood, cords: partNames.cord, skirt: partNames.skirt };
  const decimal = new Intl.NumberFormat(es ? 'es-PE' : 'en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function inspect(frame: number, sample: ContactFrame | null, failed: boolean) {
    tick = frame;
    lastContact = sample;
    get('clock').textContent = decimal.format(tick / 60) + ' s';
    get('contacts').hidden = !sample;
    const note = failed ? t('Could not fit the cloth. Springs remain available.', 'No se pudo ajustar la tela. Los resortes siguen disponibles.') :
      sample ? '' : t('No matching cloth surface on this rig.', 'Este modelo no tiene una superficie de tela compatible.');
    if (get('contact-note').textContent !== note) get('contact-note').textContent = note;
    if (!sample) return;
    const body = get('pairs');
    if (body.childElementCount !== sample.stats.length) {
      body.replaceChildren();
      for (const _ of sample.stats) {
        const row = document.createElement('tr');
        for (const tag of ['th','td','td','td']) row.append(document.createElement(tag));
        body.append(row);
      }
    }
    for (const [i, s] of sample.stats.entries()) {
      const cells = body.children[i].children;
      const values = [zoneTitles[s.zone], String(s.before), String(solving ? s.after : s.before),
        decimal.format(solving ? s.correctionMm : 0) + ' mm'];
      for (const [j, value] of values.entries()) if (cells[j].textContent !== value) cells[j].textContent = value;
    }
    get('cost').textContent = decimal.format(sample.ms) + ' ms';
  }
  function switchContact(active: boolean) {
    solving = active;
    view.collision(active);
    btn('collision').setAttribute('aria-checked', String(active));
    btn('collision').textContent = active ? t('On','Activa') : t('Off','Inactiva');
    if (lastContact) inspect(tick, lastContact, false);
  }
  function forceFold(on: boolean) {
    forced = on;
    btn('force').setAttribute('aria-pressed', String(on));
    btn('force').textContent = on ? t('Release fold','Soltar pliegue') : t('Force fold','Forzar pliegue');
    view.fold(on ? 1 : 0);
  }
  switchContact(true);
  btn('collision').onclick = () => switchContact(!solving);
  btn('force').onclick = () => forceFold(!forced);
  choices('gaits', es ? ['Giro','Caminar','Correr','Extremas'] : ['Turn','Walk','Run','Extreme'], i => {
    movement = i;
    get('stride').hidden = i !== 0 || !rigs.get(active)?.parts.includes('skirt');
    view.rewind(movements[i]);
    play(true);
  });
  btn('next').onclick = () => { play(false); view.next(); };
  btn('rest').onclick = () => {
    play(false);
    if (forced) forceFold(false);
    view.rewind(movements[movement]);
  };
  let mood = '', mouth = '';
  choices('mood', es ? ['Natural','Feliz','Enojo','Triste','Asombro','Guiño'] : ['Neutral','Happy','Angry','Sad','Surprise','Wink'], i => {
    mood = ['', 'happy','angry','sad','surprised','blinkRight'][i]; view.expression(mood, mouth);
  });
  choices('mouth', ['—','A','E','I','O','U'], i => {
    mouth = ['', 'aa','ee','ih','oh','ou'][i]; view.expression(mood, mouth);
  });
  const stop = (status = '') => {
    tracking?.abort(); tracking = undefined;
    btn('stop').hidden = true;
    btn('camera').hidden = btn('socket').hidden = get('port-row').hidden = false;
    get('tracking').textContent = status;
    view.track();
  };
  async function start(camera: boolean) {
    stop();
    play(false);
    view.rewind(movements[movement]);
    tracking = new AbortController();
    const { signal } = tracking;
    btn('camera').hidden = btn('socket').hidden = get('port-row').hidden = true;
    btn('stop').hidden = false;
    get('tracking').textContent = t('Connecting…','Conectando…');
    const disconnected = () => stop(t('Disconnected','Desconectado'));
    const receive: Parameters<typeof connectLocal>[1] = frame => {
      get('tracking').textContent = frame ? t('Tracking live','Seguimiento activo') : t('Waiting for face','Esperando rostro');
      view.track(frame);
    };
    try {
      if (camera) await startCamera(options.cameraUrl, receive, disconnected, signal);
      else connectLocal(input('port').valueAsNumber, receive, disconnected, signal);
    } catch (e) { if (!signal.aborted) stop(String(e)); }
  }
  btn('camera').onclick = () => void start(true);
  btn('socket').onclick = () => void start(false);
  btn('stop').onclick = () => stop();
  const visibility = () => { if (document.hidden && tracking) stop(); };
  document.addEventListener('visibilitychange', visibility);
  for (const [id,key] of [['title','name'],['author','author']] as const) input(id).oninput = () => {
    metadata[active][key] = input(id).value;
    root.querySelector('h1')!.textContent = metadata[active].name;
    change(false);
  };
  const name = () => metadata[active].name.replace(/[^\p{L}\p{N} _-]/gu,'').trim() || 'Avatar';
  btn('cloth-vrm').onclick = () => {
    const profile = view.clothProfile();
    if (!files || !profile) return;
    try { save(exportGarmentVRM(files.vrm, profile), name() + '.cloth.vrm', 'model/gltf-binary'); }
    catch (e) { fail(String(e)); }
  };
  for (const key of ['glb','vrm'] as const) btn(key).onclick = () => {
    if (files) save(files[key], name() + '.' + key, 'model/gltf-binary');
  };
  const importGuard = () => {
    const ticket = ++importing, start = version;
    return () => !closed && ticket === importing && version === start;
  };
  // Keep one replaceable local slot. A new file never overwrites a bundled source.
  const local = sources.length;
  btn('open').onclick = () => input('avatar').click();
  input('avatar').onchange = async () => {
    const file = input('avatar').files?.[0];
    if (!file) return;
    const applicable = importGuard();
    input('avatar').value = '';
    try {
      if (file.size > 96 * 1024 * 1024) throw Error('VRM > 96 MiB');
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!applicable()) return;
      const rig = describeRig(bytes);
      rigs.set(local, rig);
      supports.delete(local);
      metadata[local] = { name: rig.name, author: rig.author };
      sources[local] = { label: 'Local', meta: metadata[local], native: true, load: async () => bytes };
      bases.delete(local);
      recipes[local] = fresh();
      switchTo(local, true); variants();
    } catch (e) { if (applicable()) fail(String(e)); }
  };
  btn('auto-profile').onclick = () => { delete recipes[active].profile; refresh(); change(false); };
  btn('import-profile').onclick = () => input('profile').click();
  input('profile').onchange = async () => {
    const file = input('profile').files?.[0];
    if (!file) return;
    const applicable = importGuard();
    input('profile').value = '';
    try {
      if (file.size > 32768) throw Error('Profile too large');
      const profile = readMotionProfile(JSON.parse(await file.text()));
      if (applicable()) {
        recipes[active].profile = profile;
        refresh(); change(false);
      }
    } catch (e) { if (applicable()) fail(String(e)); }
  };
  btn('save').onclick = () => save(new TextEncoder().encode(JSON.stringify(recipes[active], null, 2)), name()+'.avatar.json','application/json');
  btn('load').onclick = () => input('json').click();
  input('json').onchange = async () => {
    const file = input('json').files?.[0];
    if (!file) return;
    const applicable = importGuard();
    input('json').value = '';
    try {
      if (file.size > 65536) throw Error('Invalid settings file');
      const parsed: Recipe = readRecipe(JSON.parse(await file.text()));
      if (!applicable()) return;
      recipes[active] = parsed;
      refresh(); change(false);
    } catch { if (applicable()) fail(t('Choose valid Avatar Lab settings.','Selecciona ajustes válidos de Avatar Lab.')); }
  };
  if (!standalone) btn('close').onclick = () => host.close();
  host.oncancel = e => { if (standalone) { e.preventDefault(); stop(); play(false); } };
  function dispose() {
    if (closed) return;
    closed = true; stop(); clearTimeout(timer);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pagehide', pagehide);
    bases.clear();
    worker.terminate(); view.close(); host.remove();
  }
  function pagehide(e: PageTransitionEvent) {
    if (e.persisted) { stop(); play(false); }
    else dispose();
  }
  window.addEventListener('pagehide', pagehide);
  host.onclose = dispose;
  refresh();
  if (sources[active].native) {
    frame(true);
    (get('tabs').children[1] as HTMLButtonElement).click();
  }
  change();
  return host;
}
