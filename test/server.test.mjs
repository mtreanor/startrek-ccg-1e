// The server end to end: two players, hidden cards, saving and coming back.
// Set MONGODB_TEST_URI to run it against a real MongoDB as well.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import WebSocket from 'ws';
import { startServer } from '../server/index.mjs';

const PASSWORD = 'engage';

function player(port, join) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), seen = [], waiting = [];
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', ...join })));
  ws.on('message', (raw) => { const m = JSON.parse(raw); const w = waiting.findIndex(([ok]) => ok(m)); if (w >= 0) waiting.splice(w, 1)[0][1](m); else seen.push(m); });
  const next = (ok) => new Promise((resolve, reject) => {
    const i = seen.findIndex(ok);
    if (i >= 0) { const [m] = seen.splice(0, i + 1).slice(-1); resolve(m); return; }
    const t = setTimeout(() => reject(new Error('Nothing came')), 3000);
    waiting.push([ok, (m) => { clearTimeout(t); resolve(m); }]);
  });
  return { ws, next, state: (ok = () => true) => next((m) => m.t === 'state' && ok(m.view, m)), send: (m) => ws.send(JSON.stringify(m)), close: () => ws.close() };
}

async function wholeGame(options) {
  let server = await startServer({ password: PASSWORD, ...options });
  const call = async (method, path, body, { password = PASSWORD, links = '' } = {}) => {
    const res = await fetch(`http://127.0.0.1:${server.port}/api/${path}`, { method, headers: { 'x-password': password, 'x-links': links, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    // Without the password: the site opens, but no creating games, changing decks or seeing other people's games.
    const outside = { password: 'wrong' };
    assert.equal((await call('GET', 'hello', null, outside)).body.allowed, false);
    assert.equal((await call('POST', 'games', { name: 'X', deck: 'starter-romulan' }, outside)).status, 401);
    assert.equal((await call('POST', 'decks', { name: 'X', cards: {} }, outside)).status, 401);
    assert.equal((await call('GET', 'decks', null, outside)).status, 200);
    // Pages and card data are served; nothing outside those folders is.
    const get = async (path) => { const r = await fetch(`http://127.0.0.1:${server.port}${path}`); await r.arrayBuffer(); return r.status; };
    assert.equal(await get('/data/cards.json'), 200);
    assert.ok([200, 503].includes(await get('/')), 'the site, or a note that it isn’t built');
    assert.equal(await get('/%2e%2e%2fpackage.json'), 404);
    assert.equal(await get('/server/index.mjs'), 404);
    const starter = (await call('GET', 'decks')).body.find((d) => d.id === 'starter-romulan');
    const deck = (await call('POST', 'decks', { name: 'Mine', cards: { ...starter.cards, draw: { ...starter.cards.draw, 'not-a-card': 3 } } })).body;
    assert.equal(deck.cards.draw['not-a-card'], undefined);
    assert.equal((await call('PUT', `decks/${deck.id}`, { ...deck, name: 'Renamed' })).body.name, 'Renamed');
    assert.equal((await call('PUT', 'decks/starter-romulan', deck)).status, 400);

    const mine = (await call('POST', 'games', { name: 'Ann', deck: deck.id })).body;
    const a = player(server.port, mine);
    assert.equal((await a.state()).view.phase, 'lobby');
    // Each player has their own link. The second is used here without the password, as a friend would.
    const keys = (await call('GET', 'games')).body.find((g) => g.code === mine.code).keys, theirs = { code: mine.code, key: keys[1] };
    const invite = `games/${mine.code}/${keys[1]}`, friend = { password: '', links: `${mine.code}:${keys[1]}` };
    assert.equal(keys[0], mine.key); assert.notEqual(keys[0], keys[1]);
    assert.equal((await call('GET', `games/${mine.code}/${keys[0]}`, null, outside)).body.seat, 0);
    assert.equal((await call('GET', invite, null, outside)).body.seat, 1);
    assert.equal((await call('GET', `games/${mine.code}/guess`)).status, 404);
    assert.equal((await call('GET', `games/${mine.code}`)).status, 404, 'the code alone opens nothing');
    assert.equal((await call('POST', invite, { name: 'Bo' }, outside)).status, 400, 'a deck is needed');
    assert.equal((await call('POST', `games/${mine.code.toLowerCase()}/${keys[1]}`, { name: 'Bo', deck: 'starter-klingon' }, outside)).body.seat, 1);
    assert.equal((await call('POST', invite, { name: 'Someone', deck: 'starter-romulan' }, outside)).body.seats[1].name, 'Bo', 'opening it again changes nothing');
    const own = (await call('GET', 'games', null, friend)).body;
    assert.deepEqual(own.map((g) => g.code), [mine.code]);
    assert.ok(!JSON.stringify(own).includes(keys[0]), 'nobody is shown the other player’s link');
    assert.deepEqual((await call('GET', 'games', null, outside)).body, []);
    assert.equal((await call('POST', 'decks', { name: 'Bo’s', cards: starter.cards }, friend)).status, 200);
    assert.equal((await call('DELETE', `games/${mine.code}`, null, friend)).status, 401);
    const b = player(server.port, theirs);
    const sa = await a.state((v) => v.phase === 'mission'), sb = await b.state((v) => v.phase === 'mission'), va = sa.view, vb = sb.view;
    assert.equal(sa.invite, keys[1]); assert.equal(sb.invite, undefined);
    assert.equal(va.me, 0); assert.equal(vb.me, 1);
    const [me, other] = va.turn === 0 ? [a, b] : [b, a], view = va.turn === 0 ? va : vb;
    const id = view.zones[`mis:${view.me}`][0];
    me.send({ t: 'act', action: { t: 'move', ids: [id], to: 'line' } });
    assert.ok((await other.state((v) => v.zones.line.length === 1)).view.cards[id].c);
    other.send({ t: 'undo' });
    assert.match((await other.next((m) => m.t === 'no')).message, /undo/);
    me.send({ t: 'undo' });
    await other.state((v) => v.zones.line.length === 0);
    me.send({ t: 'act', action: { t: 'move', ids: [id], to: 'line' } });
    me.send({ t: 'chat', text: 'hello' });
    await other.state((v) => v.log.at(-1).text === 'hello');
    const spy = player(server.port, { code: mine.code, key: 'guess' });
    await spy.next((m) => m.t === 'refused');

    // Restart the server: everything is still there.
    const closed = new Promise((r) => a.ws.once('close', r));
    await server.stop();
    await closed;
    server = await startServer({ password: PASSWORD, ...options });
    const listed = (await call('GET', 'games')).body.find((g) => g.code === mine.code);
    assert.equal(listed.phase, 'mission');
    assert.equal((await call('GET', invite, null, outside)).body.seat, 1, 'the links still work');
    const back = player(server.port, mine);
    assert.deepEqual((await back.state()).view.zones.line, [id]);
    assert.ok((await call('GET', 'decks')).body.some((d) => d.name === 'Renamed'));
    assert.equal((await call('DELETE', `games/${mine.code}`)).status, 200);
    await back.next((m) => m.t === 'gone');
    assert.equal((await call('GET', invite)).status, 404);

    const solo = (await call('POST', 'games', { solo: true, deck: deck.id, oppDeck: deck.id })).body;
    const s = player(server.port, solo);
    assert.equal((await s.state()).view.me, 0);
    s.send({ t: 'as', seat: 1 });
    assert.equal((await s.state((v) => v.me === 1)).view.phase, 'mission');
    s.close();
    await call('DELETE', `games/${solo.code}`); await call('DELETE', `decks/${deck.id}`);
  } finally { await server.stop(); }
}

test('a game between two players survives a restart (files)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'stccg-'));
  try { await wholeGame({ dir }); } finally { await rm(dir, { recursive: true, force: true }); }
});

test('the same with MongoDB', { skip: !process.env.MONGODB_TEST_URI }, () => wholeGame({ uri: process.env.MONGODB_TEST_URI }));
