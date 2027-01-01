// The game server: serves the site, keeps decks and games, and relays moves.
//   MONGODB_URI     where to save (without it, files in .data/, for development)
//   GAME_PASSWORD   if set, needed to create a game; players' links work without it
//   PORT            set by Render
// These can also go in a .env file next to package.json.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { SECTIONS, makeCatalog } from '../play/shared/catalog.js';
import { STARTERS } from '../play/shared/starters.js';
import { makeRooms } from './rooms.mjs';
import { openStore } from './store.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const squeeze = promisify(gzip);
const hash = (s) => createHash('sha256').update(String(s ?? '')).digest();
const problem = (status, message) => Object.assign(new Error(message), { status });
const clean = (v, max = 40) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export async function startServer({ port = 0, uri = '', dir, password = '', random } = {}) {
  const catalog = makeCatalog(JSON.parse(readFileSync(join(ROOT, 'public/data/cards.json'), 'utf8')), JSON.parse(readFileSync(join(ROOT, 'public/data/text.json'), 'utf8')));
  const store = await openStore({ uri, dir });
  const rooms = makeRooms({ store, catalog, random });
  const secret = hash(password);
  const allowed = (given) => !password || timingSafeEqual(secret, hash(given));
  // Headers can't hold every letter, so the site sends the password encoded.
  const needPassword = async (req) => { if (allowed(passwordIn(req))) return; await new Promise((r) => setTimeout(r, 400)); throw problem(401, 'That password isn’t right.'); };
  const passwordIn = (req) => { try { return decodeURIComponent(req.headers['x-password'] || ''); } catch { return ''; } };

  // The games this browser has links to, sent as "CODE:KEY,CODE:KEY".
  async function gamesOf(req) {
    const links = String(req.headers['x-links'] || '').split(',').slice(0, 20).map((l) => l.split(':'));
    const found = await Promise.all(links.map(async ([code, key]) => { const room = await rooms.load(code); return room && room.seatOf(key) >= 0 ? room : null; }));
    return [...new Set(found.filter(Boolean))];
  }

  // ---- Decks ----
  function readDeck(body) {
    const name = clean(body?.name, 60);
    if (!name) throw problem(400, 'Give the deck a name.');
    const cards = {};
    let total = 0;
    for (const s of SECTIONS) {
      cards[s] = {};
      for (const [id, n] of Object.entries(body.cards?.[s] || {})) {
        const copies = Math.trunc(Number(n));
        if (!catalog.has(id) || !(copies > 0)) continue;
        cards[s][id] = Math.min(copies, 99);
        total += cards[s][id];
      }
    }
    if (total > 1000) throw problem(400, 'That’s too many cards for one deck.');
    return { name, cards };
  }
  async function findDeck(id) {
    if (!id) return null;
    const deck = STARTERS.find((d) => d.id === id) || await store.get('decks', String(id));
    if (!deck) throw problem(404, 'That deck isn’t there any more.');
    return { name: deck.name, cards: deck.cards };
  }

  async function api(method, parts, body, req) {
    const [what, id, more] = parts;
    if (what === 'decks') {
      if (method === 'GET' && !id) return [...await store.list('decks'), ...STARTERS];
      // Changing decks takes the password or a link to a game.
      if (!allowed(passwordIn(req)) && !(await gamesOf(req)).length) throw problem(401, 'To make or change decks, enter the password on the Games page, or open your link to a game first.');
      if (STARTERS.some((d) => d.id === id)) throw problem(400, 'Starter decks can’t be changed. Copy it first.');
      if (method === 'POST' && !id) { const deck = { id: randomBytes(9).toString('hex'), ...readDeck(body), updatedAt: Date.now() }; await store.put('decks', deck); return deck; }
      if (method === 'PUT' && id) {
        if (!await store.get('decks', id)) throw problem(404, 'That deck was deleted.');
        const deck = { id, ...readDeck(body), updatedAt: Date.now() };
        await store.put('decks', deck);
        return deck;
      }
      if (method === 'DELETE' && id) { await store.remove('decks', id); return {}; }
    }
    if (what === 'games') {
      if (method === 'GET' && !id) { // every game and its links with the password; otherwise just your own
        if (password && !allowed(passwordIn(req))) return (await gamesOf(req)).map((r) => r.summary()).sort((a, b) => b.updatedAt - a.updatedAt);
        return (await store.list('games', { without: ['state', 'preset'] })).map((g) => ({ ...g.summary, keys: g.summary.solo ? [g.keys[0]] : g.keys }));
      }
      if (method === 'POST' && !id) {
        await needPassword(req);
        const solo = Boolean(body.solo), deck = await findDeck(body.deck), oppDeck = await findDeck(body.oppDeck);
        if (!deck || (solo && !oppDeck)) throw problem(400, solo ? 'Choose both decks.' : 'Choose your deck.');
        return rooms.create({ solo, fast: Boolean(body.fast), name: clean(body.name, 24) || 'Player 1', oppName: clean(body.oppName, 24) || 'Player 2', deck, oppDeck });
      }
      if (id && more && (method === 'GET' || method === 'POST')) { // a player's link
        const room = await rooms.load(id), seat = room ? room.seatOf(more) : -1;
        if (seat < 0) throw problem(404, 'This link doesn’t go to a game. It may have been cut short, or the game was deleted.');
        if (method === 'POST') room.sit(seat, { name: clean(body.name, 24), deck: await findDeck(body.deck) });
        return { ...room.summary(), seat };
      }
      if (method === 'DELETE' && id) {
        await needPassword(req); await rooms.remove(id); return {}; }
    }
    throw problem(404, 'Not found');
  }

  async function readBody(req) {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) { size += chunk.length; if (size > 200000) throw problem(413, 'Too big'); chunks.push(chunk); }
    if (!size) return {};
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) || {}; } catch { throw problem(400, 'Bad request'); }
  }

  // ---- Files: the built site, then public/ (cards, icons, data) ----
  const packed = new Map();
  async function serveFile(req, res, path) {
    const safe = normalize(decodeURIComponent(path)).replace(/^([/\\]|\.\.)+/, '');
    let found = null;
    for (const dir of ['dist-play', 'public']) {
      const full = join(ROOT, dir, safe);
      const info = safe && full.startsWith(join(ROOT, dir)) && await stat(full).catch(() => null);
      if (info && info.isFile()) { found = { full, info }; break; }
    }
    if (!found) {
      if (extname(safe)) { res.writeHead(404).end('Not found'); return; }
      const full = join(ROOT, 'dist-play/index.html'); // any other address is a page of the site
      const info = await stat(full).catch(() => null);
      if (!info) { res.writeHead(503, { 'Content-Type': 'text/plain' }).end('The site isn’t built yet. Run: npm run build:play'); return; }
      found = { full, info };
    }
    const { full, info } = found, ext = extname(full), tag = `"${info.size.toString(36)}-${Math.trunc(info.mtimeMs).toString(36)}"`;
    const forever = full.includes(`${join('dist-play', 'assets')}`);
    const headers = { 'Content-Type': TYPES[ext] || 'application/octet-stream', ETag: tag, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': forever ? 'public, max-age=31536000, immutable' : /\.(webp|png)$/.test(ext) ? 'public, max-age=604800' : 'no-cache' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, headers).end(); return; }
    let data;
    if (['.js', '.css', '.json', '.html', '.svg'].includes(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
      if (packed.get(full)?.tag !== tag) packed.set(full, { tag, data: squeeze(await readFile(full)) });
      data = await packed.get(full).data;
    } else data = await readFile(full);
    res.writeHead(200, { ...headers, 'Content-Length': data.length }).end(req.method === 'HEAD' ? undefined : data);
  }

  const server = createServer(async (req, res) => {
    const json = (status, body) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
    try {
      const path = new URL(req.url, 'http://x').pathname;
      if (path === '/healthz') { json(200, { ok: true, saving: store.kind }); return; }
      if (path.startsWith('/api/')) {
        if (path === '/api/hello') {
          const ok = allowed(passwordIn(req));
          if (!ok && passwordIn(req)) await new Promise((r) => setTimeout(r, 400));
          json(200, { allowed: ok, saving: store.kind });
          return;
        }
        const body = ['POST', 'PUT'].includes(req.method) ? await readBody(req) : {};
        json(200, await api(req.method, path.slice(5).split('/').filter(Boolean).map(decodeURIComponent), body, req));
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw problem(405, 'Not allowed');
      await serveFile(req, res, path);
    } catch (err) {
      const status = err.status || (err instanceof URIError ? 400 : err.code || err.name?.startsWith('Mongo') ? 500 : 400);
      if (status === 500) console.error(err);
      if (res.headersSent) res.destroy(); else json(status, { error: status === 500 ? 'Something went wrong on the server. Try again.' : err.message });
    }
  });

  // ---- Moves ----
  const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
  sockets.on('connection', (ws) => {
    let room = null, seat = 0;
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => room?.leave(ws));
    ws.on('message', async (raw) => {
      ws.alive = true;
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      try {
        if (m.t === 'ping') { ws.send('{"t":"pong"}'); return; }
        if (m.t === 'join') {
          if (room) return;
          const found = await rooms.load(m.code);
          const at = found ? found.seatOf(m.key) : -1;
          if (at < 0) { ws.send(JSON.stringify({ t: 'refused' })); ws.close(); return; }
          if (ws.readyState !== 1) return;
          room = found;
          seat = found.state.solo && m.as === 1 ? 1 : at;
          room.sockets.set(ws, seat);
          room.broadcast();
          return;
        }
        if (!room) return;
        if (m.t === 'as' && room.state.solo) { seat = m.seat === 1 ? 1 : 0; room.sockets.set(ws, seat); room.send(ws); return; }
        if (m.t === 'act') room.act(seat, m.action);
        else if (m.t === 'undo') room.undo(seat);
        else if (m.t === 'chat') room.chat(seat, m.text);
        else if (m.t === 'point') room.point(seat, m.id);
      } catch (err) {
        if (err instanceof TypeError || err instanceof ReferenceError) console.error(err);
        if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'no', message: err instanceof TypeError ? 'That didn’t work.' : err.message, ...(err.may && { may: m.action, hard: err.hard }) }));
      }
    });
  });
  const beat = setInterval(() => { for (const ws of sockets.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 30000);

  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, resolve); });
  return {
    port: server.address().port, saving: store.kind, rooms,
    async stop() {
      clearInterval(beat);
      await rooms.flush();
      for (const ws of sockets.clients) ws.close(1012); // "restarting": the site reconnects
      await new Promise((r) => { server.close(r); server.closeAllConnections(); });
      await store.close();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.loadEnvFile(join(ROOT, '.env')); } catch { /* no .env: the settings come from Render */ }
  const { MONGODB_URI: uri, GAME_PASSWORD: password, PORT, DATA_DIR: dir } = process.env;
  try {
    const running = await startServer({ port: Number(PORT) || 5280, uri, password, dir });
    console.log(`Listening on port ${running.port}, saving to ${running.saving}${password ? '' : '. GAME_PASSWORD isn’t set, so anyone can create games'}`);
    for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => running.stop().then(() => process.exit(0), () => process.exit(1)));
  } catch (err) {
    console.error('Couldn’t start:', err.message);
    if (uri) console.error('Check MONGODB_URI, and that MongoDB Atlas allows connections from anywhere (Network Access: 0.0.0.0/0).');
    process.exit(1);
  }
}
