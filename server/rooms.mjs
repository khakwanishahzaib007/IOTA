// Room lifecycle + request routing. Storage is injected so this runs in tests.
//   db.get(code)               -> { room, etag } | null
//   db.put(code, room, etag)   -> true if written (etag null = create only if new)
import { randomBytes, randomInt } from 'node:crypto';
import * as bluff from './bluff-engine.mjs';
import * as poker from './poker-engine.mjs';

const ENGINES = { bluff, poker };
const MAX_PLAYERS = 6;
const ROOM_TTL_MS = 12 * 60 * 60 * 1000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const token = () => randomBytes(18).toString('base64url');
const newId = () => randomBytes(6).toString('base64url');
const makeCode = () => Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');

function cleanName(n) {
  const s = String(n ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  if (!s) throw new HttpError(400, 'Enter your name.');
  return s;
}

function cleanCode(c) {
  const s = String(c ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  if (s.length !== 4) throw new HttpError(400, 'Room codes are 4 letters.');
  return s;
}

async function load(db, code, now) {
  const got = await db.get(code);
  if (!got || now - got.room.updatedAt > ROOM_TTL_MS) throw new HttpError(404, 'Room not found. Check the code.');
  return got;
}

// Read-modify-write with an etag check, retried if someone else wrote first.
async function mutate(db, code, now, fn) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const { room, etag } = await load(db, code, now);
    const changed = fn(room);
    if (changed === false) return room;
    room.v++;
    room.updatedAt = now;
    if (await db.put(code, room, etag)) return room;
    await new Promise((r) => setTimeout(r, 30 + Math.random() * 80));
  }
  throw new HttpError(503, 'The room is busy. Try again.');
}

function playerByToken(room, tok) {
  const p = room.players.find((x) => x.token === tok);
  if (!p) throw new HttpError(403, 'You are not in this room.');
  return p;
}

function seatOf(room, id) {
  return room.game ? room.game.state.players.findIndex((p) => p.id === id) : -1;
}

function tick(room, now) {
  if (!room.game) return false;
  let changed = false;
  for (let i = 0; i < 20 && ENGINES[room.game.kind].advance(room.game.state, now); i++) changed = true;
  return changed;
}

function view(room, me, now) {
  const g = room.game;
  return {
    code: room.code,
    v: room.v,
    me: me.id,
    host: room.hostId === me.id,
    hostId: room.hostId,
    settings: room.settings,
    players: room.players.map((p) => ({ id: p.id, name: p.name, host: p.id === room.hostId })),
    game: g ? ENGINES[g.kind].view(g.state, seatOf(room, me.id), now) : null,
  };
}

export async function handle(route, params, db, now = Date.now()) {
  switch (route) {
    case 'create': {
      const me = { id: newId(), name: cleanName(params.name), token: token() };
      for (let i = 0; i < 20; i++) {
        const code = makeCode();
        const room = {
          code, v: 1, createdAt: now, updatedAt: now, hostId: me.id,
          players: [me], settings: { game: 'bluff', chips: 1000 }, game: null,
        };
        if (await db.put(code, room, null)) return { token: me.token, ...view(room, me, now) };
      }
      throw new HttpError(503, 'Could not create a room. Try again.');
    }

    case 'join': {
      const code = cleanCode(params.code);
      let me;
      const room = await mutate(db, code, now, (r) => {
        me = params.token && r.players.find((p) => p.token === params.token);
        if (me) return false; // rejoining
        const nm = cleanName(params.name);
        if (r.game) throw new HttpError(409, 'That game has already started. Ask the host to end it first.');
        if (r.players.length >= MAX_PLAYERS) throw new HttpError(409, 'That room is full.');
        if (r.players.some((p) => p.name.toLowerCase() === nm.toLowerCase())) throw new HttpError(409, 'Someone in the room already has that name.');
        me = { id: newId(), name: nm, token: token() };
        r.players.push(me);
      });
      return { token: me.token, ...view(room, me, now) };
    }

    case 'state': {
      const code = cleanCode(params.code);
      let { room } = await load(db, code, now);
      let me = playerByToken(room, params.token);
      if (room.game && tick(structuredClone(room), now)) {
        room = await mutate(db, code, now, (r) => tick(r, now));
        me = playerByToken(room, params.token);
      }
      if (String(room.v) === String(params.v)) return { same: true, v: room.v };
      return view(room, me, now);
    }

    case 'action': {
      const code = cleanCode(params.code);
      const a = params.action || {};
      let me;
      const room = await mutate(db, code, now, (r) => {
        me = playerByToken(r, params.token);
        tick(r, now);
        const isHost = r.hostId === me.id;
        switch (a.type) {
          case 'settings':
            if (!isHost) throw new HttpError(403, 'Only the host can change settings.');
            if (a.game in ENGINES) r.settings.game = a.game;
            if ([500, 1000, 2000].includes(a.chips)) r.settings.chips = a.chips;
            return;
          case 'start': {
            if (!isHost) throw new HttpError(403, 'Only the host can start.');
            if (r.game && r.game.state.phase !== 'over') throw new HttpError(409, 'A game is already running.');
            if (r.players.length < 2) throw new HttpError(409, 'You need at least 2 players.');
            const kind = r.settings.game;
            const seats = r.players.map((p) => ({ id: p.id, name: p.name }));
            const state = kind === 'poker' ? poker.create(seats, { chips: r.settings.chips }, now) : bluff.create(seats, now);
            r.game = { kind, state };
            return;
          }
          case 'end':
            if (!isHost) throw new HttpError(403, 'Only the host can end the game.');
            r.game = null;
            return;
          case 'leave':
            if (r.game && seatOf(r, me.id) >= 0 && r.game.state.phase !== 'over') {
              throw new HttpError(409, 'You cannot leave during a game. The host can end it.');
            }
            r.players = r.players.filter((p) => p.id !== me.id);
            if (r.hostId === me.id && r.players.length) r.hostId = r.players[0].id;
            return;
          case 'kick': {
            if (!isHost) throw new HttpError(403, 'Only the host can remove players.');
            if (r.game) throw new HttpError(409, 'End the game first.');
            r.players = r.players.filter((p) => p.id !== a.id || p.id === me.id);
            return;
          }
          default: {
            if (!r.game) throw new HttpError(409, 'No game is running.');
            const seat = seatOf(r, me.id);
            if (seat < 0) throw new HttpError(403, 'You are not playing in this game.');
            try {
              ENGINES[r.game.kind].act(r.game.state, seat, a, now);
            } catch (e) {
              throw new HttpError(400, e.message);
            }
          }
        }
      });
      if (a.type === 'leave') return { left: true };
      return view(room, me, now);
    }

    default:
      throw new HttpError(404, 'Unknown endpoint.');
  }
}
