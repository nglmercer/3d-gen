// Loaded only by the dedicated development launcher. The rest of Ara uses its own entry point.
import { AssetLibrary, fetchSource } from '../../../src/core/assets';
import { loadedPack } from '../../../src/core/packs';
import { restorePacks, addPack, unusablePacks } from '../../../src/app/packs/store';
import { readCharacterSettings } from '../../../src/app/character-file';
import { decodeCharacter, encodeCharacter } from '../../../src/app/share';

async function localFile(path) {
  const response = await fetch('/examples/atelier/'+path, {cache:'no-store'});
  if (!response.ok) throw Error('No se pudo abrir '+path);
  return response.text();
}

async function openOutfit(actor) {
  const [lib,pack,text] = await Promise.all([
    new AssetLibrary(fetchSource(new URL('/assets/',location.href).href)).initCatalog(),
    localFile('pack/Aster.ara-pack.json'), localFile('modelo/'+actor+'.params.json'), restorePacks(),
  ]);
  const installed = loadedPack('aster');
  if (unusablePacks.has('aster') || (installed && installed.text.trim() !== pack.trim()))
    throw Error('Ya hay otro paquete llamado aster en este navegador. Para conservarlo, elige otro PUERTO al abrir el ejemplo.');
  if (!installed) await addPack({text:pack});
  const params = readCharacterSettings(text,lib.catalog);
  const code = encodeCharacter(params);
  const restored = decodeCharacter(code,params.detail);
  if (restored?.name !== actor || restored.top!=='aster/uniforme' || restored.shoes!=='aster/botines' ||
      restored.animeHair!==params.animeHair || restored.animeProportions!==params.animeProportions)
    throw Error('La receta recuperada no coincide con el uniforme.');
  const hash = new URLSearchParams({c:code,detail:params.detail,clip:'idle'});
  if (new URLSearchParams(location.hash.slice(1)).has('demo')) hash.set('demo','');
  // Ara takes over its standard share link. Reload must preserve subsequent edits.
  history.replaceState(history.state,'',location.pathname+'#'+hash);
}

const actor = new URL(location.href).searchParams.get('atelier');
try {
  if (actor==='Atelier' || actor==='Lirio') await openOutfit(actor);
  await import('../../../src/app/main.ts');
} catch (e) {
  const msg = document.createElement('p');
  msg.textContent = 'No se pudo abrir Ara. '+e.message;
  msg.setAttribute('role','alert');
  msg.style.cssText = 'padding:2em;max-width:54ch;line-height:1.6';
  const plain = document.createElement('a');
  plain.href='/app/'; plain.textContent='Abrir Ara sin elegir personaje';
  msg.append(document.createElement('br'),plain);
  document.body.replaceChildren(msg);
  console.error(e);
}
