import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { load, version } from './load.mjs';
import { readPlaybackState, socketUrl, state } from './soloist.mjs';

const { parseLrc, lyricAt, fetchLyrics } = await load('main/lyrics');

test('picking the lines for one update', () => {
  const lines = parseLrc('[00:01.00]one\n[00:03.00]two\n[00:05.50]\n[00:30.00][00:40.00]again\n[ar:x]');
  assert.deepEqual(lines.map((l) => l.ms), [1000, 3000, 5500, 30000, 40000]);
  assert.equal(lyricAt(lines, 1200, 10000), 'one / two');
  assert.equal(lyricAt(lines, 0, 2000), 'one');
  assert.equal(lyricAt(lines, 6000, 5000), '♪ ♪');
  assert.equal(lyricAt([{ ms: 0, text: 'x'.repeat(200) }], 0, 1000).length, 128);
  assert.equal(lyricAt([{ ms: 0, text: 'a'.repeat(100) }, { ms: 500, text: 'b'.repeat(100) }], 0, 1000), 'a'.repeat(100));
});

test('only an https cover gets through', () => {
  const odd = state('x');
  odd.item.decorations.visual_identity.cover = [{ url: 'file:///etc/hosts', size: 'large' }];
  assert.equal(readPlaybackState(odd).cover, '');
});

test("Soloist's two files can only point to this computer", () => {
  assert.equal(socketUrl('127.0.0.1\n', '4070\n'), 'ws://127.0.0.1:4070');
  assert.equal(socketUrl('::1', '4070'), 'ws://[::1]:4070');
  for (const [addr, port] of [['example.com', '80'], ['192.168.0.2', '80'], ['127.0.0.1@example.com', '80'], ['127.0.0.1', '80/x'], ['127.0.0.1', '0'], ['', '80']]) assert.throws(() => socketUrl(addr, port));
});

test('what lrclib gets to see, asked of a stand-in', async () => {
  const asked = [];
  const lrclib = createServer((req, res) => {
    asked.push({ url: req.url, agent: req.headers['user-agent'] });
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ syncedLyrics: '[00:01.00]hello' }));
  });
  await new Promise((r) => lrclib.listen(0, '127.0.0.1', r));
  assert.deepEqual(await fetchLyrics({ uri: 'spotify:track:x', title: 'Song', artists: ['Band'], album: 'Album', durationMs: 60000 }, `http://127.0.0.1:${lrclib.address().port}`), [{ ms: 1000, text: 'hello' }]);
  assert.deepEqual(asked, [{ url: '/api/get?track_name=Song&artist_name=Band&album_name=Album&duration=60', agent: `Presence/${version} (https://github.com/fvtr/presence)` }]);
  lrclib.close();
});
