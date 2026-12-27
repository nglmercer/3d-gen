/** Run after vite build, with CHROME pointing to Chromium. Only a loopback server is used. */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { preview } from 'vite';
import { readGLB } from '../packages/secondary-motion/binary.mjs';

const site = await preview({ preview: { port: 0, host: '127.0.0.1', open: false }, logLevel: 'error' });
const address = 'http://127.0.0.1:' + site.httpServer.address().port;
const dir = mkdtempSync(resolve(tmpdir(), 'ara-avatar-'));
const child = spawn(process.env.CHROME || '/usr/bin/chromium', [
  '--headless=new', '--no-first-run', '--disable-background-networking', '--user-data-dir=' + dir,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-debugging-port=0', 'about:blank',
], { stdio: 'ignore' });
let ws, id = 0;
const pending = new Map();

async function waitFor(test, what) {
  console.log('Checking', what);
  const until = Date.now() + 120000;
  do {
    if (await test()) return;
    await delay(250);
  } while (Date.now() < until);
  throw Error('Timed out waiting for ' + what);
}

function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    pending.set(++id, [resolve, reject]);
    ws.send(JSON.stringify({ method, params, id }));
  });
}
async function js(expression) {
  const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

try {
  const socketInfo = resolve(dir, 'DevToolsActivePort');
  await waitFor(() => existsSync(socketInfo), 'Chromium startup');
  const port = readFileSync(socketInfo, 'utf8').split('\n')[0];
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
  ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = event => {
    const { result, error, id, method, params } = JSON.parse(event.data);
    if (method === 'Runtime.exceptionThrown') console.error(params.exceptionDetails.exception?.description);
    const pair = pending.get(id);
    if (!pair) return;
    pending.delete(id);
    if (error) pair[1](error);
    else pair[0](result);
  };
  await call('Runtime.enable');
  const loadFile = async (field, file) => {
    const { result } = await call('Runtime.evaluate', { expression: 'lab("' + field + '")' });
    await call('DOM.setFileInputFiles', { objectId: result.objectId, files: [file] });
  };
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  await call('Emulation.setDeviceMetricsOverride', { width: 1340, height: 900, deviceScaleFactor: 1, mobile: false });
  await call('Page.navigate', { url: address + '/app/#demo' });
  await waitFor(() => js('!!window.ara?.store.current && document.querySelector("#loading").hidden'), 'builder');
  await js('document.querySelector(".anim-browse").click();document.querySelector(".anim-packs").click()');
  const { root } = await call('DOM.getDocument');
  const { nodeId } = await call('DOM.querySelector', { nodeId: root.nodeId, selector: '#packs-dialog [data-r=file]' });
  await call('DOM.setFileInputFiles', { nodeId, files: [resolve('examples/head-packs/lantern.ara-pack.json')] });
  await waitFor(() => js('!!document.querySelector("#head-style option[value=\\\"lantern/dawn\\\"]")'), 'Lantern registration');
  await js(`document.querySelector('#packs-dialog [data-r=done]').click();
    document.querySelectorAll('.mode-switch button')[1].click();
    const sel = document.getElementById('head-style');
    sel.value = 'lantern/dawn'; sel.dispatchEvent(new Event('change'));`);
  await waitFor(() => js('ara.store.current.params.headStyle === "lantern/dawn"'), 'builder pack mesh');
  await js(`window.original = JSON.stringify(ara.store.params);
    document.querySelector('#export-summary').click();
    document.querySelector('#avatar-lab').click();`);
  await waitFor(() => js('!!document.querySelector("#ara-avatar-lab")?.open'), 'Avatar Lab dialog');
  await js('window.lab = id => document.querySelector("#ara-avatar-lab").firstElementChild.shadowRoot.getElementById(id);true');
  const ready = () => waitFor(async () => {
    const error = await js('lab("error").textContent');
    if (error) throw Error(error);
    return js('!lab("vrm").disabled');
  }, 'VRM load');
  await ready();
  assert.match(await js('lab("stats").textContent'), /^1[34]\b/);
  await js(`lab('tabs').children[1].click();lab('presets').firstElementChild.click()`);
  await ready();
  assert.match(await js('lab("stats").textContent'), /^0\b/);
  await js(`lab('presets').children[1].click();
    lab('tabs').children[0].click();
    lab('fringe').value=.4;lab('fringe').dispatchEvent(new Event('input'));
    lab('eyeColor').value='#cc0044';lab('eyeColor').dispatchEvent(new Event('input'));
    lab('tabs').children[3].click();
    lab('title').value='LabTest';lab('title').dispatchEvent(new Event('input'));`);
  await ready();
  if (process.env.SHOT) {
    const {data} = await call('Page.captureScreenshot',{format:'png'});
    writeFileSync(process.env.SHOT,Buffer.from(data,'base64'));
  }
  for (const [key, suffix] of [['vrm','vrm'], ['glb','glb'], ['save','avatar.json']]) {
    await js('lab("' + key + '").click()');
    const path = resolve(dir, 'LabTest.' + suffix);
    await waitFor(() => existsSync(path), suffix + ' download');
    if (key === 'save') assert.equal(JSON.parse(readFileSync(path, 'utf8')).style.fringe, .4);
    else {
      const {doc} = readGLB(readFileSync(path));
      assert.equal(doc.meshes[0].extras.targetNames.length, 34);
      if (key === 'vrm') {
        assert.equal(doc.extensions.VRMC_vrm.meta.name, 'LabTest');
        assert.ok(doc.extensions.VRMC_springBone.springs.length > 10);
      } else assert.equal(doc.extensions?.VRMC_vrm, undefined);
    }
  }
  await js('lab("reset").click()');
  await ready();
  assert.equal(await js('lab("fringe").value'), '0');
  await loadFile('json', resolve(dir, 'LabTest.avatar.json'));
  await waitFor(() => js('lab("fringe").value === "0.4"'), 'restored settings');
  await ready();
  await loadFile('profile', resolve('examples/head-packs/lantern.motion.json'));
  await waitFor(() => js('!lab("auto-profile").disabled'), 'custom region file');
  await ready();
  assert.match(await js('lab("stats").textContent'), /^1[34]\b/);
  const hair = resolve(dir, 'hair-only.json');
  writeFileSync(hair, JSON.stringify({ regions: [{ material: 'Head · Hair', role: 'hair' }] }));
  await loadFile('profile', hair);
  await waitFor(() => js('lab("profile-status").textContent.startsWith("1 ")'), 'hair only profile');
  await ready();
  assert.match(await js('lab("stats").textContent'), /^6\b/);
  await js('lab("auto-profile").click()');
  await ready();
  assert.match(await js('lab("stats").textContent'), /^1[34]\b/);
  // Simulate a tracker inside the test page. No camera or external service is opened.
  await js(`window.WebSocket = class {
    constructor(url) {
      window.localTracker = this;
      this.url = url;
    }
    close() { this.closed = true; }
  };
  lab('tabs').children[2].click();
  lab('socket').click();
  localTracker.onmessage({data:JSON.stringify({yaw:.25,weights:{aa:.6,blinkLeft:1}})})`);
  assert.equal(await js('localTracker.url'), 'ws://127.0.0.1:8765');
  assert.equal(await js('lab("stop").hidden'), false);
  await js('lab("tabs").children[0].click()');
  assert.equal(await js('localTracker.closed'), true);
  const exported = resolve(dir, 'LabTest.vrm');
  await loadFile('avatar', exported);
  await waitFor(() => js('lab("title").readOnly && lab("variants").children.length === 2'), 'authored VRM');
  await ready();
  await js('lab("tabs").children[1].click()');
  const initial = await js('parseInt(lab("stats").textContent,10)');
  assert.ok(initial > 10);
  await js('lab("part-hair").value=0;lab("part-hair").dispatchEvent(new Event("input"))');
  await ready();
  assert.ok(await js('parseInt(lab("stats").textContent,10)') < initial);
  await js('lab("presets").children[1].click()');
  await ready();
  assert.equal(await js('parseInt(lab("stats").textContent,10)'), initial);
  assert.equal(await js('lab("contacts").hidden'), true);
  if (process.env.AVATAR_TEST_VRM) {
    await loadFile('avatar', resolve(process.env.AVATAR_TEST_VRM));
    await waitFor(() => js('!lab("contacts").hidden && !lab("vrm").disabled'), 'fitted contact panel');
    for (const i of [1, 2, 3]) {
      await js('lab("gaits").children[' + i + '].click();lab("play").click();lab("next").click()');
      assert.ok(await js('parseFloat(lab("clock").textContent.replace(",", "."))') > 0);
      assert.equal(await js('lab("play").getAttribute("aria-pressed")'), 'false');
    }
    await js('lab("force").click()');
    const forced = await js('lab("pairs").textContent');
    const time = await js('lab("clock").textContent');
    assert.ok(await js('Array.from(lab("pairs").children).some(row => +row.children[1].textContent > 0)'));
    await js('lab("collision").click()');
    assert.equal(await js('lab("collision").getAttribute("aria-checked")'), 'false');
    assert.notEqual(await js('lab("pairs").textContent'), forced);
    await js('lab("collision").click()');
    assert.equal(await js('lab("clock").textContent'), time);
    assert.equal(await js('lab("pairs").textContent'), forced);
    await js('lab("rest").click()');
    assert.equal(await js('lab("force").getAttribute("aria-pressed")'), 'false');
  }
  await js('lab("variants").firstElementChild.click()');
  await ready();
  assert.equal(await js('lab("title").readOnly'), false);
  await js('lab("close").click()');
  await waitFor(() => js('!document.querySelector("#ara-avatar-lab")'), 'resource cleanup');
  assert.equal(await js('JSON.stringify(ara.store.params) === window.original'),true);
  console.log('OK: imported Lantern, toggled springs, styled, downloaded VRM, GLB and recipe, retained builder state');
} finally {
  if (child.exitCode === null && !child.signalCode && child.pid) {
    const exited = once(child, 'exit');
    if (ws?.readyState === WebSocket.OPEN) {
      // Let Chrome flush the download history and close renderers before removing its profile.
      void call('Browser.close').catch(() => {});
      await Promise.race([exited, delay(3000, undefined, { ref: false })]);
    }
    if (child.exitCode === null && !child.signalCode) child.kill('SIGTERM');
    await exited;
  }
  ws?.close();
  await site.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
}
