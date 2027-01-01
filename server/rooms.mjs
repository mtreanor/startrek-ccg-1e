// Games being played. Each is kept in memory while anyone is connected, and saved
// after every change.
import { randomBytes, randomInt } from 'node:crypto';
import { act, createState, say, sit, view } from '../play/shared/engine.js';

const UNDO_STEPS = 40;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0 or 1
const NOT_UNDONE = new Set(['look', 'unlook', 'hold']); // looking can't be unseen

export const newCode = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
const newKey = () => randomBytes(18).toString('base64url');

export function makeRooms({ store, catalog, random = () => randomInt(2 ** 40) / 2 ** 40 }) {
  const env = { catalog, random };
  const rooms = new Map(); // code -> Promise<room>

  function makeRoom(doc) {
    const room = { code: doc.id, doc, state: doc.state, history: [], sockets: new Map(), saving: null, dirty: false, gone: false };

    room.summary = () => {
      const { state } = room;
      return {
        code: room.code, solo: state.solo, phase: state.phase, round: state.round, turn: state.turn, score: state.score, winner: state.winner,
        seats: state.seats.map((s, i) => ({ name: s?.name || '', deck: s?.deckName || '', taken: Boolean(doc.taken[i]) })),
        preset: doc.preset?.name || '', createdAt: doc.createdAt, updatedAt: doc.updatedAt,
      };
    };

    // Each player's link ends in their key. It lasts as long as the game does.
    room.seatOf = (key) => doc.keys.indexOf(key);

    // The second player choosing a name and deck, the first time they open their link.
    room.sit = (seat, { name, deck }) => {
      if (room.state.phase !== 'lobby' || room.state.seats[seat]?.ready) return;
      const using = deck || (seat === 1 ? doc.preset : null);
      if (!using) throw new Error('Choose a deck to play.');
      if (!name) throw new Error('Enter your name.');
      sit(room.state, seat, { name, deck: using }, env);
      doc.taken[seat] = true;
      room.save();
      room.broadcast();
    };

    // One write at a time; changes made meanwhile go in the next one.
    room.save = () => {
      room.dirty = true;
      room.saving ||= (async () => {
        try {
          while (room.dirty && !room.gone) {
            room.dirty = false;
            doc.updatedAt = Date.now();
            const { state } = room;
            await store.put('games', { ...doc, state: JSON.stringify(state), summary: room.summary() });
          }
          room.trouble = false;
        } catch (err) {
          console.error(`Saving game ${room.code} failed:`, err.message);
          room.dirty = true;
          if (!room.trouble) { room.trouble = true; room.broadcast(); }
          setTimeout(() => room.dirty && room.save(), 5000).unref();
        } finally { room.saving = null; }
      })();
      return room.saving;
    };

    room.send = (ws, extra = {}) => {
      const seat = room.sockets.get(ws);
      if (ws.readyState !== 1) return;
      const here = [0, 1].map((s) => room.state.solo || [...room.sockets.values()].includes(s));
      const last = room.history.at(-1);
      ws.send(JSON.stringify({
        t: 'state', view: view(room.state, seat), code: room.code, here, preset: doc.preset?.name || '',
        ...(seat === 0 && !room.state.solo && { invite: doc.keys[1] }), // whoever made the game can send the other link again
        canUndo: Boolean(last && (room.state.solo || last.seat === seat)), unsaved: Boolean(room.trouble), ...extra,
      }));
    };
    room.broadcast = () => { for (const ws of room.sockets.keys()) room.send(ws); };

    room.act = (seat, action) => {
      const before = JSON.stringify(room.state);
      try { act(room.state, seat, action, env); } catch (err) { room.state = JSON.parse(before); throw err; }
      if (!NOT_UNDONE.has(action.t)) {
        room.history.push({ seat, before });
        if (room.history.length > UNDO_STEPS) room.history.shift();
      }
      room.save();
      room.broadcast();
    };

    room.undo = (seat) => {
      const last = room.history.at(-1);
      if (!last) throw new Error('There’s nothing to undo.');
      if (!room.state.solo && last.seat !== seat) throw new Error('Your opponent has moved since. They’d have to undo theirs first.');
      room.history.pop();
      const { log, n } = room.state;
      const old = JSON.parse(last.before);
      // The log keeps what was undone, crossed out.
      old.log = log.map((l) => (l.n > old.n && !l.chat ? { ...l, undone: true } : l));
      old.n = n;
      room.state = old;
      say(old, seat, `${old.seats[seat].name} undid that.`);
      room.save();
      room.broadcast();
    };

    room.chat = (seat, words) => {
      const line = String(words ?? '').trim().slice(0, 400);
      if (!line) return;
      say(room.state, seat, line, { chat: true });
      room.save();
      room.broadcast();
    };

    room.point = (seat, id) => {
      if (typeof id !== 'string' || id.length > 40) return;
      for (const ws of room.sockets.keys()) if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'point', seat, id }));
    };

    room.leave = (ws) => {
      room.sockets.delete(ws);
      room.broadcast();
      if (!room.sockets.size) setTimeout(async () => {
        await room.saving;
        if (!room.sockets.size && !room.dirty && !room.saving) rooms.delete(room.code);
      }, 60000).unref();
    };
    return room;
  }

  function load(code) {
    const id = String(code || '').toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(id)) return Promise.resolve(null);
    if (!rooms.has(id)) {
      const opening = store.get('games', id).then((doc) => {
        if (!doc) { rooms.delete(id); return null; }
        const { summary, ...rest } = doc;
        return makeRoom({ ...rest, state: JSON.parse(doc.state) });
      });
      opening.catch(() => rooms.delete(id));
      rooms.set(id, opening);
    }
    return rooms.get(id);
  }

  async function create({ solo, fast, name, deck, oppName, oppDeck }) {
    let code = newCode();
    while (await load(code)) code = newCode();
    const state = createState({ solo, fast });
    sit(state, 0, { name, deck }, env);
    if (solo) sit(state, 1, { name: oppName, deck: oppDeck }, env);
    const now = Date.now();
    const room = makeRoom({ id: code, createdAt: now, updatedAt: now, keys: [newKey(), newKey()], taken: [true, Boolean(solo)], preset: solo ? null : oppDeck || null, state });
    rooms.set(code, Promise.resolve(room));
    await room.save();
    if (room.trouble) { rooms.delete(code); throw new Error('The game couldn’t be saved. Try again in a moment.'); }
    return { code, key: room.doc.keys[0], seat: 0 };
  }

  return {
    load, create,
    async remove(code) {
      const room = await load(code);
      if (!room) return;
      room.gone = true;
      await room.saving;
      rooms.delete(room.code);
      await store.remove('games', room.code);
      for (const ws of room.sockets.keys()) { ws.send(JSON.stringify({ t: 'gone' })); ws.close(); }
    },
    async flush() { for (const p of rooms.values()) { const r = await p.catch(() => null); if (r) { await r.saving; if (r.dirty) await r.save(); } } },
  };
}
