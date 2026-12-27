/** Start the optional local demo with Camelia available at first build.
 * Nothing changes in the regular Vite configuration or the production bundle.
 */
import { createServer } from 'vite';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '../../..');
const app = resolve(root,'app/index.html');

export async function editor({ port = 5197, open = false, actor = 'Atelier', strictPort = true } = {}) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Usa un puerto entre 1024 y 65535.');
  if (!['Atelier','Lirio'].includes(actor)) throw Error('Elige Atelier o Lirio.');
  for (const path of ['public/assets/base.pack','examples/atelier/pack/Aster.ara-pack.json'])
    if (!existsSync(resolve(root,path))) throw Error('Falta '+path+'. Consulta examples/atelier/README.md.');
  const server = await createServer({
    root, base:'/', configLoader:'runner', logLevel:'error', cacheDir:'out/aster-dev-cache',
    server:{ host:'127.0.0.1', port, strictPort, open:open ? '/app/?atelier='+actor : false },
    plugins:[{
      name:'aster-local-entry',
      apply:'serve',
      transformIndexHtml:{
        order:'pre',
        handler(html, context) {
          if (resolve(context.filename) !== app) return;
          const entry = 'src="/src/app/main.ts"';
          if (html.split(entry).length !== 2) throw Error('Revisar la entrada del editor de Ara.');
          // This server has no account service. Match Ara's standalone build.
          return html.replace(/<ara-account\b[^>]*><\/ara-account>/g,'')
            .replace(entry,'src="/examples/atelier/visor/iniciar.js"');
        },
      },
    }],
  });
  try {
    await server.listen();
    const base = server.resolvedUrls.local[0] + 'app/';
    console.log('Atelier · '+base+'?atelier=Atelier\nLirio   · '+base+'?atelier=Lirio\nAra     · '+base);
    return server;
  } catch (err) {
    await server.close();
    throw err;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const flags = process.argv.slice(2);
  if (flags.includes('--help')) {
    console.log('PUERTO=5197 node examples/atelier/visor/editar.mjs [--lirio] [--sin-abrir]');
  } else {
    if (flags.some(f=>!['--lirio','--sin-abrir'].includes(f))) throw Error('Opción desconocida. Usa --help.');
    const instance = await editor({port:Number(process.env.PUERTO || '5197'),
      open:!flags.includes('--sin-abrir'),actor:flags.includes('--lirio')?'Lirio':'Atelier'});
    for (const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{await instance.close();});
  }
}
