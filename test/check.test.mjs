import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { load, root } from './load.mjs';

const { isAppId, imageKey, isHttps, isLink, cleanConfig, cleanSettings, cleanData, cleanName, PORTAL_URL } = await load('shared/check');
const { buildActivity, songActivity, fit } = await load('main/activity');
const plain = (v) => JSON.parse(JSON.stringify(v));

test('an application id has 17 to 20 digits', () => {
  for (const ok of ['1'.repeat(17), '1'.repeat(18), '1'.repeat(20)]) assert.ok(isAppId(ok), ok);
  for (const no of ['', '1'.repeat(16), '1'.repeat(21), '1'.repeat(17) + 'a', `${'1'.repeat(18)}\n`, '-' + '1'.repeat(18), '１'.repeat(18)]) assert.ok(!isAppId(no), no);
  assert.equal(PORTAL_URL, 'https://discord.com/developers/applications');
});

test('pictures: a key or an https address', () => {
  for (const ok of ['logo', 'my logo', 'mp:external/abc', 'https://example.com/a.png', 'HTTPS://example.com/a.png']) assert.equal(imageKey(ok), ok);
  for (const no of ['http://example.com/a.png', 'file:///etc/hosts', 'data:image/png;base64,AA', 'javascript:alert(1)', 'https://', 'https:example.com', '']) assert.equal(imageKey(no), '', no);
  assert.ok(!isHttps('http://example.com'));
});

test('links: whole http or https addresses', () => {
  for (const ok of ['https://example.com', 'http://example.com/x?y=1']) assert.ok(isLink(ok));
  for (const no of ['example.com', 'javascript:alert(1)', 'file:///c:/x', 'https://', `https://example.com/${'x'.repeat(512)}`]) assert.ok(!isLink(no), no);
});

test('a config of any shape becomes a valid one', () => {
  const empty = { activityType: 'playing', details: '', state: '', largeImage: '', largeText: '', smallImage: '', smallText: '', timestamp: { mode: 'none' }, party: {}, buttons: [] };
  for (const junk of [undefined, null, 1, 'x', [], {}, { timestamp: null, party: 3, buttons: 'x', details: {}, activityType: 'constructor' }]) assert.deepEqual(plain(cleanConfig(junk)), empty);
  const c = cleanConfig({ details: 'x'.repeat(500), timestamp: { mode: 'countdown', durationSeconds: 1e300, start: NaN }, party: { size: -1, max: 2.9 }, buttons: [1, { label: 'a', url: 'b', more: 1 }, {}], extra: 1 });
  assert.equal(c.details.length, 128);
  assert.deepEqual(plain(c.timestamp), { mode: 'countdown', durationSeconds: 315360000 });
  assert.deepEqual(plain(c.party), { max: 2 });
  assert.deepEqual(c.buttons, [{ label: '', url: '' }, { label: 'a', url: 'b' }]);
  assert.ok(!('extra' in c));
});

test('settings: only known ones of the right kind', () => {
  assert.deepEqual(cleanSettings({ clientId: ` ${'1'.repeat(18)} `, appName: 'x', lucid: 'yes', launchAtLogin: true, nope: 1 }), { clientId: '1'.repeat(18), appName: 'x', launchAtLogin: true });
  assert.deepEqual(cleanSettings({ clientId: 'hello' }), {});
  assert.deepEqual(cleanSettings({ clientId: '' }), { clientId: '' });
  assert.equal(cleanName('  a  '), 'a');
  assert.equal(cleanName({}), '');
});

test('presets can have any name', () => {
  const d = cleanData(JSON.parse('{"presets":{"__proto__":{"details":"a"},"constructor":{"details":"b"}}}'));
  assert.deepEqual(Object.keys(d.presets), ['__proto__', 'constructor']);
  assert.equal(d.presets.toString, undefined);
  assert.equal({}.details, undefined);
});

test('what discord gets', () => {
  const cfg = cleanConfig({
    activityType: 'watching', details: 'x', state: 'two', largeImage: 'http://example.com/a.png', largeText: 'y', smallImage: 'logo',
    timestamp: { mode: 'countdown', durationSeconds: 60 }, party: { size: 3, max: 1 },
    buttons: [{ label: 'bad', url: 'example.com' }, { label: 'good', url: 'https://example.com' }],
  });
  assert.deepEqual(buildActivity(cfg, ' me ', 1000), {
    type: 3, name: 'me', details: 'x\u2800', state: 'two', largeImageText: 'y\u2800', smallImageKey: 'logo',
    startTimestamp: new Date(1000), endTimestamp: new Date(61000), partySize: 3, partyMax: 3, buttons: [{ label: 'good', url: 'https://example.com' }],
  });
  assert.equal(fit('x'.repeat(126) + '😀😀').length, 127, 'an emoji is not cut in half');

  const song = songActivity({ uri: 'u', title: 'T', artist: 'Band', album: 'A', cover: 'https://pics.test/c', lyric: '', start: 5, end: 10 }, cfg, '');
  assert.deepEqual(song, {
    type: 2, details: 'T\u2800', state: 'Band', largeImageKey: 'https://pics.test/c', largeImageText: 'y\u2800', smallImageKey: 'logo',
    startTimestamp: new Date(5), endTimestamp: new Date(10), buttons: [{ label: 'good', url: 'https://example.com' }],
  });
});

test('THIRD-PARTY.txt lists what is shipped', () => {
  execFileSync(process.execPath, [path.join(root, 'scripts/licences.mjs'), '--check'], { stdio: 'pipe' });
});
