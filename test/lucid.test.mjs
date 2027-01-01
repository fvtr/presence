// Two listening sessions, side by side because each is mostly waiting.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { follow, sleep, state } from './soloist.mjs';

test('following lucid', { concurrency: true }, async (t) => {
  await Promise.all([
    t.test('with lyrics', async () => {
      const s = await follow({ song: 'a', lyrics: true });
      await sleep(600);
      assert.equal(s.cards().length, 1);
      const first = s.cards()[0].card;
      assert.equal(first.title, 'Song a');
      assert.equal(first.cover, 'https://pics.test/large');
      assert.match(first.lyric, /^l\d/);
      assert.equal(first.end - first.start, 60000);

      await sleep(3500); // lyrics keep moving, paced
      assert.ok(s.cards().length >= 3 && s.cards().length <= 5, `lyric sends: ${s.cards().length}`);
      s.limited();

      for (const id of ['b', 'c', 'd']) {
        s.current = state(id);
        s.push({ type: 'track_changed' });
        await sleep(30);
      }
      await sleep(2300); // a run of skips ends on the last song
      assert.equal(s.cards().at(-1).card.title, 'Song d');
      assert.ok(!s.cards().some((c) => c.card.title === 'Song b'), 'skipped song was sent');
      s.limited();

      s.current = state('d', 'paused', 4000);
      s.push({ type: 'playback_changed', status: 'paused' });
      await sleep(400);
      assert.equal(s.sent.at(-1).card, null);
      s.stop();
    }),
    t.test('without lyrics', async () => {
      const s = await follow({ song: 'd', lyrics: false });
      await sleep(400);
      s.current = state('d', 'paused', 4000);
      s.push({ type: 'playback_changed', status: 'paused' });
      await sleep(300);
      assert.equal(s.sent.at(-1).card, null);
      await sleep(2100);

      s.current = state('e', 'playing', 10000);
      s.push({ type: 'playback_changed', status: 'playing' });
      await sleep(600);
      assert.equal(s.cards().at(-1).card.title, 'Song e');
      assert.equal(s.cards().at(-1).card.lyric, '');
      assert.ok(Math.abs(Date.now() - s.cards().at(-1).card.start - 10600) < 500);
      const before = s.cards().length;
      await sleep(2200);
      assert.equal(s.cards().length, before, 'resent with nothing new');

      s.current = state('e', 'playing', 40000);
      s.push({ type: 'position_sync' });
      await sleep(400);
      assert.equal(s.cards().length, before + 1, 'seek not sent');

      // a message of the wrong shape changes nothing
      s.push('{"type":"playback_state","status":"playing","item":{"decorations":{"identity":{"name":"x"},"creators":5,"playback":{"duration_ms":1}}}}');
      await sleep(100);
      assert.equal(s.sent.at(-1).card.title, 'Song e');

      s.hangUp();
      await sleep(200);
      assert.equal(s.sent.at(-1).card, null, 'card stays after lucid closes');
      assert.equal(s.lucid.lastStatus.text, 'Waiting for lucid to open');
      s.stop();
    }),
  ]);
});
