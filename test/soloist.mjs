// A stand-in for Spotify Soloist's local socket, and a follower with the update window shortened.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { load } from './load.mjs';

export const { Lucid, readPlaybackState, socketUrl } = await load('main/lucid');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const WINDOW = 2000;

export const state = (id, status = 'playing', pos = 0, duration = 60000) => ({
  type: 'playback_state', status,
  item: { uri: `spotify:track:${id}`, entity_type: 'track', decorations: {
    identity: { name: `Song ${id}` }, creators: [{ entity: { decorations: { identity: { name: 'Band' } } } }],
    parent: { entity: { decorations: { identity: { name: 'Album' } } } },
    visual_identity: { cover: [{ url: 'https://pics.test/small', size: 'small' }, { url: 'https://pics.test/large', size: 'large' }] },
    playback: { duration_ms: duration } } },
  position: { position_ms: pos, timestamp_ms: Date.now(), speed: status === 'playing' ? 1 : 0 },
});

export async function follow({ song, lyrics }) {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise((r) => server.on('listening', r));
  const dir = mkdtempSync(path.join(tmpdir(), 'soloist-'));
  writeFileSync(path.join(dir, 'ws.addr'), '127.0.0.1');
  writeFileSync(path.join(dir, 'ws.port'), String(server.address().port));
  const sent = [];
  const it = {
    current: state(song),
    sent,
    cards: () => sent.filter((s) => s.card),
    push: (msg) => server.clients.forEach((c) => c.send(typeof msg === 'string' ? msg : JSON.stringify(msg))),
    hangUp: () => server.clients.forEach((c) => c.close()),
    limited: () => it.cards().forEach((s, i, all) => i >= 2 && assert.ok(s.at - all[i - 2].at >= WINDOW - 5, 'more than 2 sends in a window')),
  };
  server.on('connection', (c) => c.on('message', (m) => JSON.parse(m).command === 'get_state' && c.send(JSON.stringify(it.current))));
  it.lucid = new Lucid({
    dataDir: dir, windowMs: WINDOW, gapMs: 1000, settleMs: 100, tickMs: 50, lyricsOn: () => lyrics,
    onCard: (card) => sent.push({ at: Date.now(), card }), onStatus: () => {},
    lyrics: async () => Array.from({ length: 200 }, (_, i) => ({ ms: i * 300, text: `l${i}` })),
  });
  it.stop = () => {
    it.lucid.stop();
    server.close();
    rmSync(dir, { recursive: true });
  };
  it.lucid.start();
  return it;
}
