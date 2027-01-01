import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './load.mjs';

const { initStore, getData, setSettings, savePreset, deletePreset } = await load('main/store');
const dir = mkdtempSync(path.join(tmpdir(), 'presence-store-'));
const file = path.join(dir, 'presence-data.json');
after(() => rmSync(dir, { recursive: true }));
const onDisk = () => JSON.parse(readFileSync(file, 'utf8'));

test('first start writes empty settings', () => {
  assert.equal(initStore(file).settings.clientId, '');
  assert.deepEqual(onDisk().settings, { clientId: '', appName: '', launchAtLogin: false, lucid: false, lucidLyrics: false });
});

test('the file of 0.2.1 is read as it is', () => {
  const config = {
    activityType: 'watching', details: 'paint dry', state: 'no spoilers', largeImage: 'https://pics.test/a.png', largeText: 'a', smallImage: 'logo', smallText: '',
    timestamp: { mode: 'elapsed', start: 1767200000000, durationSeconds: 1800 }, party: { size: 2, max: 5 }, buttons: [{ label: 'site', url: 'https://example.com' }],
  };
  const old = { settings: { clientId: '123456789012345678', appName: 'real life', launchAtLogin: true, lucid: true, lucidLyrics: true }, lastConfig: config, active: true, presets: { 'my & preset': config } };
  writeFileSync(file, JSON.stringify(old, null, 2));
  const before = readFileSync(file, 'utf8');
  initStore(file);
  assert.deepEqual(JSON.parse(JSON.stringify(getData())), old);
  assert.equal(readFileSync(file, 'utf8'), before, 'reading alone changes nothing');
});

test('changes are on the disk at once', () => {
  setSettings({ appName: 'x' });
  savePreset('__proto__', getData().lastConfig);
  assert.equal(onDisk().settings.appName, 'x');
  assert.deepEqual(Object.keys(onDisk().presets), ['my & preset', '__proto__']);
  deletePreset('__proto__');
  deletePreset('never there');
  assert.deepEqual(Object.keys(onDisk().presets), ['my & preset']);
  assert.deepEqual(readdirSync(dir), ['presence-data.json']);
});

test('a damaged file is kept next to the new one', () => {
  writeFileSync(file, '{"settings":{"clientId":"1234');
  assert.equal(initStore(file).settings.clientId, '');
  setSettings({ appName: 'new' });
  const broken = path.join(dir, 'presence-data.broken.json');
  assert.ok(existsSync(broken));
  assert.equal(readFileSync(broken, 'utf8'), '{"settings":{"clientId":"1234');
  assert.equal(onDisk().settings.appName, 'new');
});
