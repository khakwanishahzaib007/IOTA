import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle } from '../server/rooms.mjs';

// In-memory stand-in for Netlify Blobs with etag checks.
function memoryDb() {
  const m = new Map();
  let n = 0;
  return {
    async get(code) {
      const e = m.get(code);
      return e ? { room: structuredClone(e.room), etag: e.etag } : null;
    },
    async put(code, room, etag) {
      const cur = m.get(code);
      if (etag === null ? cur : !cur || cur.etag !== etag) return false;
      m.set(code, { room: structuredClone(room), etag: String(++n) });
      return true;
    },
  };
}

async function setup(n, game, clock) {
  const db = memoryDb();
  const host = await handle('create', { name: 'P0' }, db, clock.t);
  const tokens = [host.token];
  for (let i = 1; i < n; i++) tokens.push((await handle('join', { code: host.code, name: `P${i}` }, db, clock.t)).token);
  const act = (i, action) => handle('action', { code: host.code, token: tokens[i], action }, db, clock.t);
  const state = (i) => handle('state', { code: host.code, token: tokens[i] }, db, clock.t);
  await act(0, { type: 'settings', game });
  await act(0, { type: 'start' });
  return { db, code: host.code, tokens, act, state };
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

test('rooms: join rules and auth', async () => {
  const clock = { t: 1_000_000 };
  const db = memoryDb();
  const host = await handle('create', { name: 'Ann' }, db, clock.t);
  assert.match(host.code, /^[A-Z]{4}$/);
  await assert.rejects(handle('join', { code: host.code, name: 'ann' }, db, clock.t), /already has that name/);
  await assert.rejects(handle('join', { code: 'ZZZZ', name: 'Bo' }, db, clock.t), /not found/);
  const bo = await handle('join', { code: host.code, name: 'Bo' }, db, clock.t);
  await assert.rejects(handle('action', { code: host.code, token: bo.token, action: { type: 'start' } }, db, clock.t), /Only the host/);
  await assert.rejects(handle('state', { code: host.code, token: 'nope' }, db, clock.t), /not in this room/);
  const again = await handle('join', { code: host.code, token: bo.token }, db, clock.t);
  assert.equal(again.players.length, 2, 'rejoining with a token does not add a player');
  const s = await handle('state', { code: host.code, token: bo.token, v: again.v }, db, clock.t);
  assert.equal(s.same, true);
});

test('bluff: random full games keep all 52 cards and never leak hands', async () => {
  for (let g = 0; g < 25; g++) {
    const clock = { t: 1_000_000 };
    const n = 2 + (g % 4);
    const { act, state } = await setup(n, 'bluff', clock);
    let over = false;
    for (let step = 0; step < 3000 && !over; step++) {
      const views = await Promise.all([...Array(n).keys()].map(state));
      const v0 = views[0].game;
      const total = v0.players.reduce((t, p) => t + p.count, 0) + v0.pileCount + v0.discarded;
      assert.equal(total, 52, 'card conservation');
      views.forEach((v, i) => {
        assert.equal(v.game.hand.length, v.game.players[i].count);
        assert.equal(JSON.stringify(v).includes('"hand":[') && v.game.players.some((p) => p.hand), false);
      });
      if (v0.phase === 'over') { over = true; break; }
      if (v0.phase === 'challenge') {
        const others = views.map((v, i) => i).filter((i) => views[i].game.canChallenge);
        const i = pick(others);
        await act(i, { type: Math.random() < 0.25 ? 'call' : 'believe' });
      } else {
        const t = v0.turn;
        const hand = views[t].game.hand;
        if (v0.currentRank && Math.random() < 0.3) await act(t, { type: 'pass' });
        else {
          const k = 1 + Math.floor(Math.random() * Math.min(4, hand.length));
          await act(t, { type: 'play', cards: hand.slice(0, k).map((c) => c.id), rank: hand[0].rank });
        }
      }
      if (Math.random() < 0.05) clock.t += 60_000; // let a timer expire sometimes
    }
    assert.ok(over, 'game finished');
  }
});

test('bluff: illegal moves are refused', async () => {
  const clock = { t: 1_000_000 };
  const { act, state } = await setup(3, 'bluff', clock);
  const v = (await state(0)).game;
  const notTurn = (v.turn + 1) % 3;
  await assert.rejects(act(notTurn, { type: 'pass' }), /not your turn/);
  await assert.rejects(act(v.turn, { type: 'pass' }), /leader cannot pass/);
  const other = (await state(notTurn)).game.hand[0].id;
  await assert.rejects(act(v.turn, { type: 'play', cards: [other], rank: 'A' }), /do not hold/);
});

test('poker: random full games conserve chips and hide hole cards', async () => {
  for (let g = 0; g < 25; g++) {
    const clock = { t: 1_000_000 };
    const n = 2 + (g % 5);
    const { act, state } = await setup(n, 'poker', clock);
    const totalChips = n * 1000;
    let over = false;
    for (let step = 0; step < 6000 && !over; step++) {
      const views = await Promise.all([...Array(n).keys()].map(state));
      const v = views[0].game;
      assert.equal(v.players.reduce((t, p) => t + p.chips, 0) + v.pot, totalChips, 'chip conservation');
      for (let i = 0; i < n; i++) {
        views[i].game.players.forEach((p, j) => {
          if (j !== i && p.hole && v.phase === 'betting' && !views[i].game.players.every((q) => q.folded || q.allIn || q.out)) {
            // Others' cards are only visible during an all-in run-out or showdown.
            assert.fail(`player ${i} can see player ${j}'s cards mid-hand`);
          }
        });
      }
      if (v.phase === 'over') { over = true; break; }
      if (v.phase === 'handover') { clock.t += 8000; continue; }
      const t = v.turn;
      const L = views[t].game.limits;
      const r = Math.random();
      if (r < 0.15 && L.toCall > 0) await act(t, { type: 'fold' });
      else if (r < 0.4 && L.canRaise) await act(t, { type: 'raise', to: r < 0.25 ? L.maxTo : L.minTo });
      else await act(t, { type: L.toCall > 0 ? 'call' : 'check' });
      if (Math.random() < 0.02) clock.t += 60_000;
    }
    assert.ok(over, `poker game ${g} finished`);
  }
});

test('poker: invalid raises are refused', async () => {
  const clock = { t: 1_000_000 };
  const { act, state } = await setup(3, 'poker', clock);
  const v = (await state(0)).game;
  const L = (await state(v.turn)).game.limits;
  await assert.rejects(act(v.turn, { type: 'raise', to: L.minTo - 1 }), /Raise must be/);
  await assert.rejects(act(v.turn, { type: 'check' }), /cannot check/);
  await assert.rejects(act((v.turn + 1) % 3, { type: 'fold' }), /not your turn/);
});
