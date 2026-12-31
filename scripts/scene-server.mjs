/** Run from the standalone build directory with Node 20 or later. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const types = { html: 'text/html', wasm: 'application/wasm', js: 'text/javascript', css: 'text/css' };
const server = createServer(async (request, response) => {
  const path = request.url === '/' ? '/index.html' : request.url;
  if (request.method === 'GET' && /^\/(index\.html|scene-kernel\.wasm|assets\/[\w.-]+\.(js|css))$/.test(path)) {
    try {
      const data = await readFile(new URL('.' + path, import.meta.url));
      response.writeHead(200, { 'Content-Type': types[path.split('.').at(-1)] }).end(data);
      return;
    } catch { /* Return 404 for a missing optional kernel. */ }
  }
  response.writeHead(404).end();
});
server.listen(0, '127.0.0.1', () => {
  console.log(`Ara 3D Gen · Open http://127.0.0.1:${server.address().port}/ in your browser. Press Ctrl+C to stop.`);
});
