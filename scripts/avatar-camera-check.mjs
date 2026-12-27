/**
 * Real detector, synthetic frames, no camera permission or server. Build
 * public/avatar-camera.js first, then run node scripts/avatar-camera-check.mjs.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const chrome = process.env.CHROME ?? [
  '/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(existsSync);
if (!chrome) throw Error('Set CHROME to a Chromium executable');
const portrait = readFileSync('public/media/characters/adventurer.webp').toString('base64');
if (!existsSync('public/avatar-camera.js')) throw Error('Run node scripts/avatar-camera.mjs first');

// Draw the head of Ara's Adventurer into a video track. Repeat the cycle on
// a blank stream to verify face loss and restart without a physical camera.
async function exercise() {
  const image = document.querySelector('img'), video = document.querySelector('video');
  const canvas = document.querySelector('canvas'), context = canvas.getContext('2d');
  await image.decode();
  let face = false, tick = 0, problem;
  const paint = setInterval(() => {
    context.fillStyle = tick++ % 2 ? 'white' : 'black';
    context.fillRect(0, 0, 320, 240);
    if (face) context.drawImage(image, 100, 16, 144, 108, 0, 0, 320, 240);
  }, 60);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const stream = canvas.captureStream(16);
  video.srcObject = stream;
  video.onerror = event => { problem = event.error ?? Error('Video failed'); };
  try {
    await video.play();
    for (face of [false, true]) {
      const control = new AbortController();
      let calls = 0, samples = 0;
      await window.araCamera(video, frame => {
        calls++;
        if (!face && frame !== null) throw Error('Unexpected face on a blank frame');
        if (face && !frame) return;
        if (face && (frame.matrix?.length !== 16 || !frame.matrix.every(Number.isFinite) ||
          Object.keys(frame.scores).length !== 52 || !Number.isFinite(frame.scores.eyeBlinkLeft) ||
          !Number.isFinite(frame.scores.jawOpen))) throw Error('Invalid tracking result');
        samples++;
      }, control.signal);
      for (let n = 0; samples < 3 && !problem && n < 120; n++) await wait(100);
      control.abort();
      if (problem) throw problem;
      if (samples < 3) throw Error('Insufficient samples, face=' + face);
      const final = calls;
      await wait(500);
      if (calls !== final) throw Error('Camera delivered results after abort');
    }
  } finally {
    clearInterval(paint);
    stream.getTracks().forEach(track => track.stop());
  }
}

const folder = mkdtempSync(join(tmpdir(), 'ara-camera-'));
const path = join(folder, 'camera.html');
copyFileSync('public/avatar-camera.js', join(folder, 'avatar-camera.js'));
writeFileSync(path, `<!doctype html><meta charset="utf-8"><script src="avatar-camera.js"></script>
<img src="data:image/webp;base64,${portrait}"><video muted playsinline></video><canvas width="320" height="240"></canvas>
<script>(${exercise})().then(() => console.log('ARA_CAMERA_OK'), err => console.log('ARA_CAMERA_ERROR', String(err)))</script>`);

const browser = spawn(chrome, [
  '--headless=new', '--no-first-run', '--disable-background-networking', '--mute-audio',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-debugging-pipe',
  '--user-data-dir=' + join(folder, 'profile'), 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });

let timeout;
try {
  const result = new Promise((resolve, reject) => {
    timeout = setTimeout(() => reject(Error('Camera smoke test timed out')), 90000);
    browser.on('error', reject);
    browser.on('exit', code => reject(Error('Browser exited with code ' + code)));
    const send = (id, method, params = {}, sessionId) =>
      browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    const requests = [];
    let buffer = '';
    browser.stdio[4].setEncoding('utf8').on('data', data => {
      const messages = (buffer + data).split('\0');
      buffer = messages.pop();
      for (const message of messages) {
        const { id, method, result, error, params } = JSON.parse(message);
        if (error) return reject(Error(error.message));
        if (id === 1) send(2, 'Target.attachToTarget', { targetId: result.targetId, flatten: true });
        if (id === 2) {
          send(3, 'Network.enable', {}, result.sessionId);
          send(4, 'Runtime.enable', {}, result.sessionId);
          send(5, 'Page.navigate', { url: pathToFileURL(path).href }, result.sessionId);
        }
        if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) requests.push(params.request.url);
        if (method === 'Runtime.exceptionThrown') reject(Error(params.exceptionDetails.exception?.description));
        if (method === 'Runtime.consoleAPICalled') {
          if (params.args[0]?.value === 'ARA_CAMERA_ERROR') reject(Error(params.args[1].value));
          if (params.args[0]?.value === 'ARA_CAMERA_OK') resolve(requests);
        }
      }
    });
    send(1, 'Target.createTarget', { url: 'about:blank' });
  });
  assert.deepEqual(await result, [], 'The local camera script attempted HTTP requests');
  console.log('OK file:// camera detection, 52 scores, 4×4 pose matrix, empty stream, restart, abort and no HTTP requests');
} finally {
  clearTimeout(timeout);
  if (browser.pid && browser.exitCode == null && browser.signalCode == null) {
    const closed = once(browser, 'exit');
    browser.kill();
    await closed;
  }
  rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
}
