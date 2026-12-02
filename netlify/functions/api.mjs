// HTTP entry point for online rooms: /api/create, /api/join, /api/state, /api/action
//
// Storage: every version of a room is a new blob key, written with onlyIfNew.
// Overwriting one key with an etag check lets simultaneous moves silently erase
// each other, so instead two moves racing for version N+1 cannot both win:
// the loser re-reads the room and tries again (see mutate() in rooms.mjs).
//   rooms/<CODE>/v/<000123>   room state at version 123
//   rooms/<CODE>/head         { v } hint for the latest version (may lag)
import { getStore } from '@netlify/blobs';
import { handle } from '../../server/rooms.mjs';

const KEEP_VERSIONS = 20;
const store = () => getStore({ name: 'rooms', consistency: 'strong' });
const vKey = (code, v) => `${code}/v/${String(v).padStart(7, '0')}`;
const headKey = (code) => `${code}/head`;

function blobDb(context) {
  const s = store();
  const read = (key) => s.get(key, { type: 'json' });

  return {
    async get(code) {
      const hint = await read(headKey(code));
      if (!hint) return null;
      let v = hint.v;
      let room = await read(vKey(code, v));
      // The hint may point at a version that was already cleaned up: skip ahead.
      for (let i = 0; !room && i < KEEP_VERSIONS * 2; i++) room = await read(vKey(code, ++v));
      if (!room) return null;
      // The hint may lag behind: walk forward to the newest version.
      for (;;) {
        const nextRoom = await read(vKey(code, v + 1));
        if (!nextRoom) break;
        room = nextRoom;
        v++;
      }
      return { room, etag: v };
    },

    async put(code, room, etag) {
      if (etag !== null && room.v !== etag + 1) throw new Error('version mismatch');
      const { modified } = await s.setJSON(vKey(code, room.v), room, { onlyIfNew: true });
      if (!modified) return false;
      const housekeeping = Promise.all([
        s.setJSON(headKey(code), { v: room.v }),
        room.v > KEEP_VERSIONS ? s.delete(vKey(code, room.v - KEEP_VERSIONS)) : null,
      ]).catch((e) => console.error('room housekeeping failed', e));
      if (etag === null) await housekeeping; // a new room must be findable at once
      else context.waitUntil(housekeeping);
      return true;
    },
  };
}

export default async (req, context) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\//, '').replace(/\/$/, '');
  const params = Object.fromEntries(url.searchParams);
  if (req.method === 'POST') Object.assign(params, await req.json().catch(() => ({})));
  const headers = { 'cache-control': 'no-store' };
  try {
    return Response.json(await handle(route, params, blobDb(context), Date.now()), { headers });
  } catch (e) {
    if (!e.status) console.error(e);
    return Response.json({ error: e.status ? e.message : 'Server error. Try again.' }, { status: e.status || 500, headers });
  }
};

export const config = { path: '/api/*' };
