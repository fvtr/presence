// The connection, against a stand-in for Discord on a pipe of its own. Never talks to the real one.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './load.mjs';

const GOOD = '1'.repeat(18), OTHER = '2'.repeat(18), UNKNOWN = '9'.repeat(18);
const dir = mkdtempSync(path.join(tmpdir(), 'prs-'));
const pipe = process.platform === 'win32' ? `\\\\?\\pipe\\presence-test-${process.pid}` : path.join(dir, 'discord');

// Point the library at the stand-in only.
const require = createRequire(import.meta.url);
const lib = require('@xhayper/discord-rpc');
class TestClient extends lib.Client {
  constructor(o) {
    super({ ...o, transport: { type: 'ipc', pathList: [{ platform: [process.platform], format: () => pipe }] } });
  }
}
require.cache[require.resolve('@xhayper/discord-rpc')].exports = { ...lib, Client: TestClient };
const rpc = await load('main/rpc');

const open = new Set(), shakes = [], activities = [];
const frame = (op, body) => {
  const data = Buffer.from(JSON.stringify(body)), head = Buffer.alloc(8);
  head.writeUInt32LE(op, 0);
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data]);
};
const discord = createServer((s) => {
  open.add(s);
  s.on('close', () => open.delete(s));
  s.on('error', () => {});
  let buf = Buffer.alloc(0);
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 8 && buf.length >= 8 + buf.readUInt32LE(4)) {
      const op = buf.readUInt32LE(0), end = 8 + buf.readUInt32LE(4), msg = JSON.parse(buf.subarray(8, end));
      buf = buf.subarray(end);
      if (op === 0) {
        shakes.push(msg.client_id);
        if (msg.client_id === UNKNOWN) s.write(frame(2, { code: 4000, message: 'Invalid Client ID' }));
        else s.write(frame(1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1, user: { id: '1', username: 'someone', discriminator: '0' } } }));
      } else if (op === 1) {
        activities.push(msg.args.activity);
        const no = msg.args.activity?.details === 'refuse me';
        s.write(frame(1, { cmd: msg.cmd, nonce: msg.nonce, evt: no ? 'ERROR' : null, data: no ? { code: 4000, message: 'not valid' } : {} }));
      }
    }
  });
});
await new Promise((r) => discord.listen(pipe, r));
after(() => {
  rpc.stopRpc();
  discord.close();
  rmSync(dir, { recursive: true, force: true });
});

const seen = [];
const RETRY = 400; // 5 s in the app
rpc.initRpc((s) => seen.push(s), RETRY);
const until = async (what, ms = 3000) => {
  for (const end = Date.now() + ms; !what(); await new Promise((r) => setTimeout(r, 10))) assert.ok(Date.now() < end, `waited for ${what}, saw ${JSON.stringify(seen)}`);
};
const last = () => seen.at(-1);

test('without an id it says so and connects to nothing', () => {
  rpc.restart();
  assert.deepEqual(last(), { state: 'disconnected', error: 'No Application ID yet' });
  assert.equal(shakes.length, 0);
});

test('an activity set before discord answers is sent afterwards', async () => {
  void rpc.setActivity({ type: 0, details: 'early' });
  rpc.setClientId(GOOD);
  await until(() => activities.length === 1);
  assert.equal(activities[0].details, 'early');
  assert.equal(last().state, 'connected');
  assert.equal(last().userTag, 'someone');
});

test('a refused activity shows, and the next good one clears it', async () => {
  await rpc.setActivity({ type: 0, details: 'refuse me' });
  assert.equal(last().state, 'connected');
  assert.equal(last().error, 'not valid');
  await rpc.setActivity({ type: 0, details: 'fine' });
  assert.equal(last().error, undefined);
});

test('another id takes over the one connection and stays', async () => {
  rpc.setClientId(OTHER);
  await until(() => last().state === 'connected' && shakes.at(-1) === OTHER);
  await until(() => activities.at(-1)?.details === 'fine');
  const count = seen.length;
  await new Promise((r) => setTimeout(r, RETRY * 3));
  assert.equal(open.size, 1);
  assert.equal(shakes.length, 2, 'connected again for no reason');
  assert.equal(seen.length, count);
});

test('an id discord does not know', async () => {
  rpc.setClientId(UNKNOWN);
  await until(() => last().state === 'disconnected');
  assert.deepEqual(last(), { state: 'disconnected', error: 'Unknown Application ID' });
});

test('comes back after discord was closed', async () => {
  rpc.setClientId(GOOD);
  await until(() => last().state === 'connected');
  const before = shakes.length;
  for (const s of open) s.destroy();
  await until(() => last().state === 'disconnected');
  assert.equal(last().error, 'Discord disconnected');
  await until(() => last().state === 'connected');
  assert.equal(shakes.length, before + 1);
  await rpc.clearActivity();
  assert.equal(activities.at(-1), undefined);
});
