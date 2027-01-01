// Runs the built app in the real Electron with empty settings of its own, without showing a window or talking
// to Discord, and tries what the page must not be able to do. npm run smoke
process.env.SMOKE_TEST = '1';
const assert = require('node:assert/strict');
const { existsSync, readFileSync, rmSync } = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, shell } = require('electron');

const opened = [];
shell.openExternal = async (url) => void opened.push(url);
require('../dist/main.js');
const data = app.getPath('userData');
assert.match(data, /presence-smoke-/);
const giveUp = setTimeout(() => finish(new Error('no answer')), 20000);
let asked = false;
// The app quits by itself after a moment; here the checks decide when.
app.on('before-quit', (e) => asked || e.preventDefault());

function finish(error) {
  clearTimeout(giveUp);
  asked = true;
  console.log(error ? `smoke failed: ${error.stack ?? error}` : 'smoke passed');
  app.on('quit', () => {
    try {
      rmSync(data, { recursive: true, force: true });
    } catch {
      /* Windows may still hold a file */
    }
  });
  app.exit(error ? 1 : 0);
}

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', () => check(win).then(() => finish(), finish));
});

async function check(win) {
  const run = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`, true);
  const url = win.webContents.getURL();
  assert.equal(win.isVisible(), false);

  // the page is a plain page
  assert.deepEqual(await run('return [typeof require, typeof process, typeof module, typeof window.api.getData]'), ['undefined', 'undefined', 'undefined', 'function']);
  const prefs = win.webContents.getLastWebPreferences();
  assert.deepEqual([prefs.sandbox, prefs.contextIsolation, prefs.nodeIntegration, prefs.webSecurity], [true, true, false, true]);

  // it goes nowhere, opens nothing and can't reach the network
  assert.equal(await run('return window.open("https://example.com") === null'), true);
  await run('location.href = "https://example.com/"; await new Promise((r) => setTimeout(r, 300));');
  assert.equal(win.webContents.getURL(), url);
  assert.equal(await run('return fetch("https://example.com").then(() => "through", () => "blocked")'), 'blocked');
  assert.equal(await run('return new Promise((r) => { const i = new Image(); i.onload = () => r("through"); i.onerror = () => r("blocked"); i.src = "data:image/gif;base64,R0lGODlhAQABAAAAACw="; })'), 'blocked');
  assert.equal(await run('const s = document.createElement("script"); s.textContent = "window.inline = 1"; document.head.append(s); return typeof window.inline'), 'undefined');
  assert.equal(await run('return navigator.permissions.query({ name: "notifications" }).then((p) => p.state)'), 'denied');
  assert.equal(BrowserWindow.getAllWindows().length, 1);

  // first start: the app asks for its id, and takes only something that can be one
  assert.equal(await run('return document.getElementById("setupBanner").hidden'), false);
  await run('await window.api.updateSettings({ clientId: "not an id", appName: 5, other: 1 })');
  const settings = () => JSON.parse(readFileSync(path.join(data, 'presence-data.json'), 'utf8')).settings;
  assert.deepEqual(settings(), { clientId: '', appName: '', launchAtLogin: false, lucid: false, lucidLyrics: false });
  await run('await window.api.openPortal("https://example.com")');
  assert.deepEqual(opened, ['https://discord.com/developers/applications']);

  // any shape is survived, and presets come back
  await run('for (const x of [undefined, null, 5, "x", [], { buttons: 1 }]) { await window.api.apply(x); await window.api.saveLast(x); await window.api.savePreset(x, x); }');
  await run('await window.api.savePreset("__proto__", { details: "odd" })');
  assert.equal(await run('return (await window.api.loadPreset("__proto__")).details'), 'odd');
  assert.equal(await run('return window.api.loadPreset("constructor")'), null);

  // closing the panel only hides it
  win.close();
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(win.isDestroyed(), false);
  assert.ok(existsSync(data));
}
