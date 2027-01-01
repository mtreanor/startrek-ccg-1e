// The game itself. act() changes a state in place, or throws and the caller keeps
// the old one. It keeps the rules and the bookkeeping of a real table (whose turn,
// where cards are, RANGE used, points) and leaves what the cards say to the players.
// A rule some card could lift is refused with `may` set; the same action with
// `force` goes through, and the log says so.
import { num } from './catalog.js';
import { canFire, goal, isResponse, judge, judgeAttempt, judgeBattle, judgeEnd, judgeReveal, judgeSolve, misseed, rangeLeft, spanBetween, spanOf, unseedable, wormholes } from './rules.js';
import { exists, inside, isPile, isSecret, placeOf, under, zone } from './zones.js';

export const PHASES = ['doorway', 'mission', 'dilemma', 'facility', 'play'];
export const PHASE_NAMES = { lobby: 'Waiting', doorway: 'Doorways', mission: 'Missions', dilemma: 'Dilemmas', facility: 'Facilities', play: 'Play', over: 'Game over' };
const LOG_LIMIT = 250;
const other = (seat) => 1 - seat;
const fail = (message) => { throw new Error(message); };

// Stops a move that breaks the rules. Returns what the log should say if it was forced.
function gate(a, { never = [], rule = [] }) {
  if (never.length) fail(never.join(' '));
  if (!rule.length) return undefined;
  if (!a.force) throw Object.assign(new Error(rule.join(' ')), { may: true });
  return [`Said a card allows it. ${rule.join(' ')}`];
}
// For things only a card can make happen: fine while one is being carried out.
const byCard = (state, a, why) => gate(a, { rule: (state.zones.stage || []).length ? [] : [why] });

// ---- Setting up ----
export function createState({ solo = false, fast = false } = {}) {
  return {
    phase: 'lobby', solo, fast, turn: 0, first: 0, round: 0, step: 'play', plays: 0, passed: [false, false],
    seats: [null, null], score: [0, 0], show: [false, false], look: [null, null], hold: null,
    cards: {}, zones: { line: [], stage: [] }, attempt: null, battle: null, last: [], log: [], n: 0,
  };
}

function newId(state, env) {
  for (;;) {
    let id = 'c';
    while (id.length < 8) id += Math.floor(env.random() * 36).toString(36);
    if (!Object.hasOwn(state.cards, id)) return id;
  }
}

export function shuffled(list, env) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(env.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Sit down with a deck. The game starts once both seats have one.
export function sit(state, seat, { name, deck }, env) {
  if (state.phase !== 'lobby') fail('The game has already started.');
  state.seats[seat] = { name, deckName: deck?.name || '' };
  if (deck) {
    const piles = { missions: 'mis', seed: 'seed', draw: 'deck', q: 'qdeck', tent: 'tent' };
    for (const [section, pile] of Object.entries(piles)) {
      const z = `${pile}:${seat}`;
      for (const id of state.zones[z] || []) delete state.cards[id];
      const ids = [];
      for (const [c, n] of Object.entries(deck.cards[section] || {})) {
        if (!env.catalog.has(c)) continue;
        for (let i = 0; i < n; i++) { const id = newId(state, env); state.cards[id] = { c, o: seat, z, up: false }; ids.push(id); }
      }
      state.zones[z] = pile === 'seed' || pile === 'tent' ? ids : shuffled(ids, env);
    }
    state.seats[seat].ready = true;
  }
  if (state.seats.every((s) => s?.ready)) {
    state.first = state.turn = env.random() < 0.5 ? 0 : 1;
    state.phase = 'doorway';
    say(state, null, `${state.seats[state.first].name} goes first.`);
    settle(state, env);
  }
}

const pile = (state, kind, seat) => (state.zones[`${kind}:${seat}`] ||= []);
const typeOf = (state, env, id) => env.catalog.get(state.cards[id].c).type;

// Cards a player could still seed in this phase.
function toSeed(state, seat) {
  return state.phase === 'mission' ? pile(state, 'mis', seat).length : pile(state, 'seed', seat).length;
}

function enter(state, env, phase) {
  state.phase = phase;
  state.passed = [false, false];
  state.turn = state.first;
  if (phase !== 'play') { if (!toSeed(state, state.turn)) state.turn = other(state.turn); say(state, null, `— ${phase[0].toUpperCase()}${phase.slice(1)} phase —`, { mark: true }); return; }
  for (const s of [0, 1]) {
    const left = [...pile(state, 'seed', s)];
    if (left.length) { place(state, left, `out:${s}`); for (const id of left) state.cards[id].own = true; say(state, null, `${state.seats[s].name}’s ${left.length} unused seed ${left.length === 1 ? 'card is' : 'cards are'} out of play.`); }
    place(state, pile(state, 'deck', s).slice(0, 7), `hand:${s}`, { append: true });
  }
  state.round = 1;
  say(state, null, '— The game begins. Each player draws seven cards. —', { mark: true });
  say(state, null, `${state.seats[state.turn].name}’s turn 1.`, { mark: true });
}

// Moves on from seed phases that have nothing left in them.
function settle(state, env) {
  for (;;) {
    const at = PHASES.indexOf(state.phase);
    if (at < 0 || state.phase === 'play') return;
    const empty = !toSeed(state, 0) && !toSeed(state, 1);
    const done = state.passed[0] && state.passed[1] && state.phase !== 'mission';
    const plain = ['Dilemma', 'Artifact', 'Facility', 'Site'];
    const skip = state.phase === 'doorway' && ![0, 1].some((s) => pile(state, 'seed', s).some((id) => !plain.includes(typeOf(state, env, id))));
    if (!empty && !done && !skip) return;
    enter(state, env, PHASES[at + 1]);
  }
}

function seeded(state, seat) {
  if (state.fast && state.phase !== 'mission') { state.passed[seat] = false; if (!toSeed(state, seat)) state.passed[seat] = true; return; }
  state.passed = [false, false];
  const next = other(seat);
  if (toSeed(state, next)) state.turn = next;
  else if (toSeed(state, seat)) { state.turn = seat; state.passed[next] = true; }
}

// ---- Seeing cards ----
export function canSee(state, seat, id) {
  const card = state.cards[id], z = zone(card.z);
  if (card.kn) return true;
  if (card.own) return card.o === seat; // unused seed cards: they'd give away what was seeded
  if (['discard', 'out', 'bonus'].includes(z.kind)) return true;
  if (z.kind === 'deck' || z.kind === 'qdeck') {
    const look = state.look[seat];
    return Boolean(look && look.z === card.z && (!look.n || state.zones[card.z].indexOf(id) < look.n));
  }
  if (isSecret(card.z)) return card.o === seat || (z.kind === 'hand' && state.show[z.seat]);
  return card.up || card.o === seat;
}
const everyone = (state, id) => canSee(state, 0, id) && canSee(state, 1, id);

// The game as one player sees it. Hidden cards have no identity in it at all.
export function view(state, seat) {
  const zones = {}, counts = {}, cards = {};
  for (const [z, ids] of Object.entries(state.zones)) {
    counts[z] = ids.length;
    const seen = isSecret(z) ? ids.filter((id) => canSee(state, seat, id)) : ids;
    zones[z] = seen;
    for (const id of seen) {
      const { c, ...rest } = state.cards[id];
      cards[id] = canSee(state, seat, id) ? { c, ...rest } : { o: rest.o, z: rest.z, up: false, ...(rest.stop && { stop: true }) };
    }
  }
  const { log, look, ...rest } = state;
  return {
    ...rest, me: seat, zones, counts, cards, look: look[seat], theyLook: look[other(seat)]?.z || null, last: state.last.filter((id) => cards[id]),
    log: log.map(({ own, hush, warn, ...l }) => ({ ...l, ...(own && l.seat === seat && { text: own }), ...(warn && (!hush || l.seat === seat ? { warn } : hush !== 'seed' && { warn: ['Said a card allows it.'] })) })),
  };
}

// ---- The log ----
export function say(state, seat, text, extra = {}) {
  state.log.push({ n: ++state.n, seat, text, ...extra });
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

const join = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
function namesOf(state, env, ids, seen) {
  const known = ids.filter(seen), hidden = ids.length - known.length;
  const names = known.map((id) => env.catalog.get(state.cards[id].c).name);
  const short = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
  if (hidden) short.push(hidden === 1 ? (names.length ? 'a hidden card' : 'a card') : `${hidden} ${names.length ? 'hidden ' : ''}cards`);
  return join(short);
}
const publicName = (state, env, id) => (everyone(state, id) ? env.catalog.get(state.cards[id].c).name : 'a face-down card');

function where(state, env, z) {
  const p = zone(z);
  if (p.loc) return env.catalog.get(state.cards[p.loc].c).name;
  if (p.kind === 'on') return publicName(state, env, p.id);
  return 'the table';
}

// ---- Moving cards ----
// Puts cards in a zone and nothing else. Top of a pile is index 0.
function place(state, ids, to, { index, append } = {}) {
  for (const id of ids) { const from = state.zones[state.cards[id].z]; const i = from.indexOf(id); if (i >= 0) from.splice(i, 1); }
  const list = (state.zones[to] ||= []);
  const at = index === undefined ? (isPile(to) && !append ? 0 : list.length) : index < 0 ? list.length : Math.min(index, list.length);
  list.splice(at, 0, ...ids);
  for (const id of ids) state.cards[id].z = to;
}

// Leaving play: a clean card, with nothing left on it.
function putAway(state, ids, kind, { index, append } = {}) {
  for (const id of ids) {
    const card = state.cards[id], from = card.z;
    const held = [...(state.zones[`on:${id}`] || [])];
    if (held.length) {
      if (kind === 'discard' || kind === 'out') putAway(state, held, 'discard');
      else place(state, held, inside(from) ? from : `table:${card.o}`);
    }
    delete state.zones[`on:${id}`];
    if (kind === 'deck' && inside(from)) index ??= 0;
    // An artifact belongs to whoever earned it until it leaves play.
    const owner = kind === 'hand' ? card.o : card.home ?? card.o;
    place(state, [id], `${kind}:${owner}`, { index, append });
    state.cards[id] = { c: card.c, o: owner, z: `${kind}:${owner}`, up: false, ...(owner !== (card.home ?? owner) && { home: card.home }) };
    if (state.attempt?.cur === id) state.attempt.cur = null;
  }
}

function mayTouch(state, seat, id) {
  if (typeof id !== 'string' || !Object.hasOwn(state.cards, id)) fail('That card has moved. Try again.');
  const card = state.cards[id], z = zone(card.z);
  if (isPile(card.z) && z.seat !== seat) fail('That’s in your opponent’s pile.');
  if ((z.kind === 'deck' || z.kind === 'qdeck') && !canSee(state, seat, id)) fail('Look through the deck first.');
}

function move(state, seat, a, env) {
  const ids = [...new Set(Array.isArray(a.ids) ? a.ids : [])];
  if (!ids.length || ids.length > 200) fail('No cards to move.');
  ids.forEach((id) => mayTouch(state, seat, id));
  let to = a.to;
  if (!exists(state, to)) fail('That spot isn’t there any more.');
  const target = zone(to);
  const def = (id) => env.catalog.get(state.cards[id].c);
  const froms = ids.map((id) => state.cards[id].z);
  const index = Number.isInteger(a.index) ? a.index : undefined;
  const text = (names) => describe(state, env, ids, froms, to, names, index);
  const sees = new Set(ids.filter((id) => everyone(state, id)));
  const mine = new Set(ids.filter((id) => canSee(state, seat, id)));

  if (ids.some((id) => state.cards[id].z === 'line')) {
    if (to !== 'line') {
      const id = ids.find((k) => state.cards[k].z === 'line');
      const busy = Object.keys(state.zones).some((z) => placeOf(state, z) === id && state.zones[z].length);
      if (busy) fail('Move the cards at that location somewhere else first.');
    }
  }
  if (to === 'line' && ids.some((id) => !['Mission', 'Time Location'].includes(def(id).type))) fail('Only missions go on the spaceline.');
  if (target.kind === 'on') for (const id of ids) if (id === target.id || under(state, id).includes(target.id)) fail('A card can’t go aboard itself.');

  // Judged from what this player can see, so a refusal can't tell them about a hidden card.
  const notes = gate(a, judge(view(state, seat), seat, ids, to, env.catalog, { index }));
  const effect = state.zones.stage.length > 0;
  const played = state.phase === 'play' && inside(to) ? ids.filter((id) => zone(state.cards[id].z).kind === 'hand' && !isResponse(def(id), target.kind)) : [];
  const seeding = PHASES.includes(state.phase) && state.phase !== 'play' && ids.some((id) => ['seed', 'mis'].includes(zone(state.cards[id].z).kind)) && inside(to);

  if (isPile(to)) {
    // Ships docked at an outpost that's lost are left in space.
    if (['discard', 'out'].includes(target.kind)) for (const id of ids) {
      const docked = def(id).type === 'Facility' && inside(state.cards[id].z) ? (state.zones[`on:${id}`] || []).filter((k) => def(k).type === 'Ship' && !ids.includes(k)) : [];
      if (docked.length) { for (const k of docked) delete state.cards[k].dock; place(state, docked, state.cards[id].z); }
    }
    putAway(state, ids, target.kind, { index, append: target.kind === 'hand' });
    say(state, seat, '', {});
  } else {
    // Ships use up RANGE.
    let trip = '';
    for (const id of ids) {
      const card = state.cards[id];
      if (def(id).type !== 'Ship' || isPile(card.z)) continue;
      if (target.kind !== 'on') delete card.dock;
      const a1 = placeOf(state, card.z), b1 = placeOf(state, to);
      if (!a1 || !b1 || a1 === b1) continue;
      delete card.dock;
      if (wormholes(state, env.catalog)) { trip = ' by wormhole'; continue; }
      const span = spanBetween(state, env.catalog, a1, b1, seat);
      card.used = (card.used || 0) + span;
      trip = ` (span ${span}, RANGE ${rangeLeft(state, env.catalog, id)} left)`;
    }
    // A copy of a mission that's already out is shared: it goes on top of the first.
    if (to === 'line' && state.phase === 'mission') {
      const twin = ids.length === 1 && !def(ids[0]).uni && state.zones.line.find((k) => k !== ids[0] && def(k).name === def(ids[0]).name);
      if (twin) { to = `at:${twin}`; state.cards[twin].shared = true; }
    }
    const fresh = ids.filter((id) => isPile(state.cards[id].z));
    place(state, ids, to, { index });
    for (const id of fresh) { state.cards[id].up = target.kind === 'seeds' ? false : a.up !== false; delete state.cards[id].own; }
    for (const id of ids) {
      if (target.kind === 'seeds') state.cards[id].up = false;
      if (to === 'stage') state.cards[id].up = true;
      if (state.attempt?.cur === id && to !== 'stage') state.attempt.cur = null;
    }
    say(state, seat, '', { trip });
  }
  const entry = state.log.at(-1), trip = entry.trip || '';
  delete entry.trip;
  const name = state.seats[seat].name;
  entry.text = `${name} ${text((id) => sees.has(id) || everyone(state, id))}${trip}.`;
  entry.own = `${name} ${text((id) => mine.has(id) || canSee(state, seat, id))}${trip}.`;
  if (entry.own === entry.text) delete entry.own;
  if (notes) entry.warn = target.kind === 'seeds' ? [notes[0].replace('Said a card allows it. ', '')] : notes;
  // The reason could give away a card the other player can't see, and a mis-seed is a fair bluff.
  if (notes && target.kind === 'seeds') entry.hush = 'seed';
  else if (notes && ids.some((id) => !everyone(state, id))) entry.hush = true;
  state.last = ids;
  if (state.phase === 'play' && state.turn === seat) {
    state.plays += played.length;
    state.others = (state.others || 0) + played.filter((id) => !['Personnel', 'Ship', 'Equipment'].includes(def(id).type)).length;
    if (!effect && !played.length && ids.some((id, i) => inside(froms[i]) && zone(froms[i]).kind !== 'stage') && inside(to) && zone(to).kind !== 'stage') state.step = 'orders';
  }
  if (state.phase === 'play') spacedock(state, env);
  if (seeding) { seeded(state, seat); settle(state, env); }
}

function describe(state, env, ids, froms, to, seen, index) {
  const names = namesOf(state, env, ids, seen);
  const t = zone(to), f = zone(froms[0]);
  const type = typeOf(state, env, ids[0]);
  const known = seen(ids[0]);
  const spot = where(state, env, to);
  const fromPile = isPile(froms[0]);
  const source = { discard: ' from the discard pile', deck: ' from the deck', out: ' from out of play', tent: ' from Q’s Tent', qdeck: ' from the Q-Continuum', hand: ' from hand', bonus: ' from the point area' }[f.kind] || '';
  switch (t.kind) {
    case 'hand': return `took ${names} into hand${f.kind === 'hand' ? '' : source}`;
    case 'deck': case 'qdeck': return `put ${names} ${index === undefined || index === 0 ? 'on top of' : index < 0 ? 'on the bottom of' : 'into'} the ${t.kind === 'deck' ? 'draw deck' : 'Q-Continuum'}`;
    case 'discard': return `discarded ${names}${f.kind === 'hand' ? ' from hand' : ''}`;
    case 'out': return `placed ${names} out of play`;
    case 'bonus': return `set ${names} aside for points`;
    case 'tent': case 'seed': case 'mis': return `put ${names} away`;
    case 'line': return f.kind === 'line' ? `moved ${names} along the spaceline` : `placed ${names} on the spaceline`;
    case 'seeds': return f.kind === 'seed' ? `seeded ${names} under ${spot}` : `put ${names} under ${spot}`;
    case 'stage': return fromPile ? `played ${names}${f.kind === 'hand' ? '' : source}` : `showed ${names}`;
    case 'table': return fromPile ? `put ${names} on the table${f.kind === 'hand' ? '' : source}` : `moved ${names} to the table`;
    default:
  }
  if (fromPile) {
    const tail = f.kind === 'hand' || f.kind === 'seed' ? '' : source;
    if (f.kind === 'seed' || f.kind === 'mis') return `seeded ${names} ${t.kind === 'on' ? 'on' : 'at'} ${spot}${tail}`;
    return known && ['Personnel', 'Ship', 'Equipment'].includes(type) ? `reported ${names} to ${spot}${tail}` : `played ${names} ${t.kind === 'on' ? 'on' : 'at'} ${spot}${tail}`;
  }
  const host = t.kind === 'on' ? typeOf(state, env, t.id) : '';
  if (type === 'Ship' && known) {
    if (host === 'Facility') return `docked ${names} at ${spot}`;
    if (f.kind === 'on' && placeOf(state, froms[0]) === placeOf(state, to)) return `undocked ${names}`;
    return `flew ${names} from ${where(state, env, froms[0])} to ${spot}`;
  }
  if (['Ship', 'Facility'].includes(host)) return `beamed ${names} ${host === 'Ship' ? 'aboard' : 'to'} ${spot}`;
  if (t.kind === 'pl') return `beamed ${names} down to ${spot}`;
  if (t.kind === 'on') return `put ${names} on ${spot}`;
  return `moved ${names} to ${t.kind === 'sp' ? 'space at ' : ''}${spot}`;
}

// ---- Groups: a ship's crew or an Away Team ----
export function groupIds(state, grp) {
  return (state.zones[grp] || []).flatMap((id) => [id, ...under(state, id)]);
}
function stopGroup(state, grp) {
  for (const id of groupIds(state, grp)) state.cards[id].stop = true;
  const z = zone(grp);
  if (z.kind === 'on' && state.cards[z.id]) state.cards[z.id].stop = true;
}
function groupName(state, env, grp) {
  const z = zone(grp);
  return z.kind === 'on' ? `the crew of ${where(state, env, grp)}` : `the Away Team at ${where(state, env, grp)}`;
}
const goodGroup = (state, grp) => exists(state, grp) && ['on', 'pl', 'sp'].includes(zone(grp).kind);

// ---- Repairs ----
const isFacility = (state, env, id) => Object.hasOwn(state.cards, id) && typeOf(state, env, id) === 'Facility';
const hurt = (state, env) => Object.keys(state.cards).filter((id) => state.cards[id].dmg && zone(state.cards[id].z).kind === 'on' && isFacility(state, env, zone(state.cards[id].z).id));
function spacedock(state, env) {
  for (const id of hurt(state, env)) {
    const post = zone(state.cards[id].z).id;
    if (!(state.zones[`on:${post}`] || []).some((k) => env.catalog.get(state.cards[k].c).name === 'Spacedock')) continue;
    delete state.cards[id].dmg; delete state.cards[id].dock;
    say(state, null, `Spacedock repairs ${env.catalog.get(state.cards[id].c).name}.`);
  }
}
// Two full turns docked at an outpost do it too. card.dock counts them.
function repairs(state, env, ending, starting) {
  for (const id of hurt(state, env)) {
    const card = state.cards[id];
    if (/no repairs/i.test(env.catalog.get(state.cards[zone(card.z).id].c).text || '')) continue;
    if (card.o === ending && card.dock !== undefined && ++card.dock >= 2) { delete card.dmg; delete card.dock; say(state, null, `${env.catalog.get(card.c).name} is repaired after two full turns in dock.`); }
    if (card.o === starting) card.dock ??= 0;
  }
}

// ---- Winning ----
function checkWin(state, env) {
  if (state.phase !== 'play') return;
  const need = goal(state, env.catalog), [x, y] = state.score;
  const out = !pile(state, 'deck', 0).length && !pile(state, 'deck', 1).length;
  if (Math.max(x, y) < need && !out) return;
  state.phase = 'over'; state.attempt = null; state.battle = null;
  state.winner = x === y ? null : x > y ? 0 : 1;
  say(state, null, `${out && Math.max(x, y) < need ? 'Both draw decks have run out. ' : ''}${state.winner === null ? 'The game is a draw' : `${state.seats[state.winner].name} wins`}, ${Math.max(x, y)} to ${Math.min(x, y)}.`, { big: true });
}

// ---- Everything a player can do ----
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const whole = (v, min, max) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fail('That needs a number.'); };

const ACTIONS = {
  move,

  draw(state, seat, a) {
    const ids = pile(state, 'deck', seat).slice(0, whole(a.n ?? 1, 1, 60));
    if (state.phase !== 'play') fail('You draw your first cards when play begins.');
    if (!ids.length) fail('Your draw deck is empty.');
    const warn = byCard(state, a, 'You draw one card, at the end of your turn.');
    place(state, ids, `hand:${seat}`, { append: true });
    state.last = ids;
    return [ids.length === 1 ? 'drew a card' : `drew ${ids.length} cards`, warn];
  },

  shuffle(state, seat, a, env) {
    const z = `${['deck', 'qdeck', 'tent', 'discard', 'hand'].includes(a.pile) ? a.pile : 'deck'}:${seat}`;
    const warn = ['deck', 'qdeck'].includes(zone(z).kind) ? byCard(state, a, 'Decks aren’t shuffled again unless a card says to.') : undefined;
    reshuffle(state, z, env);
    return [`shuffled their ${{ deck: 'draw deck', qdeck: 'Q-Continuum', tent: 'Q’s Tent', discard: 'discard pile', hand: 'hand' }[zone(z).kind]}`, warn];
  },

  // Looking through a deck, or at its top cards. Your opponent is told.
  look(state, seat, a) {
    if (!['deck', 'qdeck'].includes(a.pile)) fail('There’s nothing to look at there.');
    const owner = a.seat === other(seat) ? other(seat) : seat;
    if (owner !== seat && !state.solo && !a.n) fail('You can only look at the top of your opponent’s deck.');
    const n = a.n ? whole(a.n, 1, 60) : 0;
    const warn = byCard(state, a, 'You can’t look at a deck unless a card says to.');
    state.look[seat] = { z: `${a.pile}:${owner}`, n };
    const which = `${owner === seat ? 'their' : `${state.seats[owner].name}’s`} ${a.pile === 'deck' ? 'draw deck' : 'Q-Continuum'}`;
    return [n ? `looked at the top ${n === 1 ? 'card' : `${n} cards`} of ${which}` : `is looking through ${which}`, warn];
  },

  unlook(state, seat, a, env) {
    const look = state.look[seat];
    state.look[seat] = null;
    if (!look) return null;
    if (a.shuffle) { reshuffle(state, look.z, env); return 'finished looking and shuffled'; }
    return 'finished looking';
  },

  flip(state, seat, a, env) {
    const ids = board(state, a.ids);
    const before = new Map(ids.map((id) => [id, everyone(state, id)]));
    const up = !state.cards[ids[0]].up;
    const warn = byCard(state, a, ids.some((id) => zone(state.cards[id].z).kind === 'seeds') ? 'Cards under a mission stay face down until someone attempts it.' : 'Cards in play don’t turn over unless a card says to.');
    for (const id of ids) { if (!canSee(state, seat, id) && !up) fail('You can’t see that card.'); state.cards[id].up = up; if (!up) delete state.cards[id].kn; }
    return [`turned ${namesOf(state, env, ids, (id) => up || before.get(id))} face ${up ? 'up' : 'down'}`, warn];
  },

  stop(state, seat, a, env) {
    const ids = board(state, a.ids), on = a.on !== false;
    const warn = on ? undefined : byCard(state, a, 'Stopped cards can act again when the next turn starts.');
    for (const id of ids) { if (on) state.cards[id].stop = true; else delete state.cards[id].stop; }
    return [`${on ? 'stopped' : 'unstopped'} ${namesOf(state, env, ids, (id) => everyone(state, id))}`, warn];
  },

  damage(state, seat, a, env) {
    const ids = board(state, a.ids), on = !state.cards[ids[0]].dmg;
    if (ids.some((id) => !['Ship', 'Facility'].includes(typeOf(state, env, id)))) fail('Only ships and outposts are damaged.');
    const warn = on ? undefined : byCard(state, a, 'A ship is repaired by two full turns docked at an outpost, or by Spacedock.');
    for (const id of ids) { if (on) state.cards[id].dmg = true; else delete state.cards[id].dmg; }
    return [`marked ${namesOf(state, env, ids, (id) => everyone(state, id))} as ${on ? 'damaged' : 'repaired'}`, warn];
  },

  count(state, seat, a, env) {
    const [id] = board(state, [a.id]), card = state.cards[id];
    card.n = whole((card.n || 0) + whole(a.by, -99, 99), 0, 999);
    if (!card.n) delete card.n;
    return `set the counter on ${publicName(state, env, id)} to ${card.n || 0}`;
  },

  note(state, seat, a, env) {
    const [id] = board(state, [a.id]), note = text(a.text, 80);
    if (note) state.cards[id].note = note; else delete state.cards[id].note;
    return note ? `noted on ${publicName(state, env, id)}: “${note}”` : `cleared the note on ${publicName(state, env, id)}`;
  },

  // RANGE changed by a card, or a move that shouldn't have counted.
  range(state, seat, a, env) {
    const [id] = board(state, [a.id]);
    if (typeOf(state, env, id) !== 'Ship') fail('Only ships have RANGE.');
    state.cards[id].used = whole(a.used, -50, 99);
    return `set ${publicName(state, env, id)}’s RANGE left to ${rangeLeft(state, env.catalog, id)}`;
  },

  show(state, seat, a, env) {
    const ids = [...new Set(Array.isArray(a.ids) ? a.ids : [])];
    if (!ids.length) fail('No cards to show.');
    for (const id of ids) { mayTouch(state, seat, id); if (!canSee(state, seat, id)) fail('You can’t see that card.'); }
    for (const id of ids) state.cards[id].kn = true;
    state.last = ids;
    return `showed ${namesOf(state, env, ids, () => true)}`;
  },

  showHand(state, seat) {
    state.show[seat] = !state.show[seat];
    return state.show[seat] ? 'is playing with their hand face up' : 'hid their hand again';
  },

  pass(state, seat, a, env) {
    if (!PHASES.includes(state.phase) || state.phase === 'play') fail('There’s nothing to pass on.');
    if (state.phase === 'mission') fail('All missions have to be placed.');
    if (!state.fast && state.turn !== seat) fail('It’s your opponent’s turn to seed.');
    state.passed[seat] = true;
    say(state, seat, `${state.seats[seat].name} ${state.fast ? 'is done seeding' : 'passed'}.`);
    if (!state.fast && !state.passed[other(seat)]) { if (toSeed(state, other(seat))) state.turn = other(seat); else state.passed[other(seat)] = true; }
    settle(state, env);
    return null;
  },

  // Takes back a seeded card, to seed it again. It goes back to that card's phase if
  // that has passed, and the turn is theirs until they've seeded something.
  unseed(state, seat, a, env) {
    const id = typeof a.id === 'string' && Object.hasOwn(state.cards, a.id) ? a.id : fail('That card has moved. Try again.');
    const { phase, why } = unseedable(state, seat, id, env.catalog);
    if (why) fail(why);
    const card = state.cards[id], name = env.catalog.get(card.c).name, from = card.z, z = zone(from), kind = phase === 'mission' ? 'mis' : 'seed';
    const spot = z.loc && from !== 'line' ? ` from ${z.kind === 'seeds' ? 'under ' : ''}${where(state, env, from)}` : '', known = everyone(state, id);
    place(state, [id], `${kind}:${seat}`, { index: 0 });
    state.cards[id] = { c: card.c, o: seat, z: `${kind}:${seat}`, up: false };
    if (z.kind === 'at' && !(state.zones[from] || []).some((k) => typeOf(state, env, k) === 'Mission')) delete state.cards[z.loc].shared;
    const back = phase !== state.phase;
    state.phase = phase;
    if (state.fast && phase !== 'mission' && !back) state.passed[seat] = false; else state.passed = [false, false];
    state.turn = seat;
    const line = (n) => `${state.seats[seat].name} took back ${n}${spot}.`;
    say(state, seat, line(known ? name : 'a seeded card'), known ? {} : { own: line(name) });
    if (back) say(state, null, `— Back to the ${phase} phase —`, { mark: true });
    return null;
  },

  // Goes back on "done" while seeding at the same time.
  unpass(state, seat) { state.passed[seat] = false; return 'isn’t done seeding after all'; },

  step(state, seat, a) {
    if (state.phase !== 'play' || state.turn !== seat) fail('It isn’t your turn.');
    const warn = a.step === 'play' && state.step !== 'play' ? gate(a, { rule: ['You play a card before giving orders, not after.'] }) : undefined;
    state.step = a.step === 'play' ? 'play' : 'orders';
    return [state.step === 'orders' ? 'is executing orders' : 'went back to card plays', warn];
  },

  endTurn(state, seat, a, env) {
    if (state.phase !== 'play') fail('The game isn’t in play.');
    if (state.turn !== seat) fail('It isn’t your turn.');
    if (state.attempt) fail('Finish the mission attempt first.');
    if (state.battle) fail('Finish the battle first.');
    if (state.zones.stage.length) fail('Finish with the cards in the middle of the table first: discard them, or put them where they go.');
    const warn = a.draw === false && pile(state, 'deck', seat).length ? gate(a, { rule: ['You have to draw a card to end your turn.'] }) : undefined;
    const extra = pile(state, 'table', seat).some((id) => state.cards[id].up && env.catalog.get(state.cards[id].c).name === 'The Traveler: Transcendence') ? 1 : 0;
    const top = a.draw === false ? [] : pile(state, 'deck', seat).slice(0, 1 + extra);
    place(state, top, `hand:${seat}`, { append: true });
    say(state, seat, `${state.seats[seat].name} ${top.length ? `drew ${top.length > 1 ? 'two cards' : 'a card'} and ended` : 'ended'} the turn.`, { warn });
    state.turn = other(seat);
    if (state.turn === state.first) state.round++;
    state.step = 'play'; state.plays = 0; state.others = 0; state.hold = null; state.last = top;
    if (state.counter?.seat === seat) state.counter = null; // the chance to hit back has gone
    repairs(state, env, seat, state.turn);
    for (const card of Object.values(state.cards)) { delete card.stop; delete card.used; }
    say(state, null, `${state.seats[state.turn].name}’s turn ${state.round}.`, { mark: true });
    return null;
  },

  attempt(state, seat, a, env) {
    if (state.phase !== 'play') fail('The game isn’t in play.');
    if (state.attempt) fail('A mission attempt is already under way.');
    if (!goodGroup(state, a.grp)) fail('Choose an Away Team or a ship.');
    const warn = gate(a, judgeAttempt(state, seat, a.grp, env.catalog));
    if (state.zones.stage.length) fail('Finish with the cards in the middle of the table first.');
    const loc = placeOf(state, a.grp), mission = env.catalog.get(state.cards[loc].c);
    state.attempt = { loc, seat, grp: a.grp, cur: null, met: 0 };
    state.step = 'orders';
    say(state, seat, `${state.seats[seat].name}: ${groupName(state, env, a.grp)} attempts ${mission.name}.`, { warn, big: true });
    return null;
  },

  // Turns over the bottom seed card. Artifacts go to the top of the stack until the mission's solved.
  reveal(state, seat, a, env) {
    const at = attempting(state, seat);
    if (at.cur) fail('Deal with the card that’s showing first.');
    const seeds = state.zones[`seeds:${at.loc}`] || [];
    const warn = gate(a, judgeReveal(state, env.catalog));
    const id = seeds.findLast((k) => !state.cards[k].up) || fail('There are no more cards to face.');
    const c = env.catalog.get(state.cards[id].c);
    at.met++;
    state.cards[id].up = true;
    state.last = [id];
    // Does it belong here? Its owner can't solve this mission if it doesn't.
    const owner = state.cards[id].o, wrong = misseed(c, env.catalog.get(state.cards[at.loc].c), seeds.filter((k) => k !== id && state.cards[k].o === owner && !(c.type === 'Dilemma' && state.cards[k].up)).map((k) => env.catalog.get(state.cards[k].c)));
    if (wrong) state.cards[id].wrong = true;
    if (['Artifact', 'Personnel'].includes(c.type) && !wrong) { place(state, [id], `seeds:${at.loc}`, { index: 0 }); return [`found ${c.type === 'Artifact' ? 'an artifact: ' : ''}${c.name}. It’s earned if the mission is solved`, warn]; }
    place(state, [id], 'stage');
    at.cur = id;
    say(state, seat, `${groupName(state, env, at.grp).replace(/^t/, 'T')} encounters ${c.name}!${wrong ? ` ${wrong}` : ''}`, { big: true, warn });
    return null;
  },

  // What became of the card being faced:
  //   done  discard it and carry on      stay  it goes back under, the team is stopped
  //   stop  discard it, team is stopped  out   a mis-seed, out of play
  resolve(state, seat, a, env) {
    const at = attempting(state, seat), id = at.cur || fail('There’s no card to resolve.');
    const c = env.catalog.get(state.cards[id].c), team = groupName(state, env, at.grp), points = num(c.points);
    if (!['done', 'stay', 'stop', 'out'].includes(a.how)) fail('Say what became of it.');
    const wrong = state.cards[id].wrong;
    const note = gate(a, { rule: wrong && a.how !== 'out' ? ['That card was mis-seeded, so it has no effect and goes out of play.'] : !wrong && a.how === 'out' ? ['That card was seeded properly, so it has to be faced.'] : [] });
    if (note) say(state, seat, note[0]);
    if (a.how === 'stay') {
      place(state, [id], `seeds:${at.loc}`);
      Object.assign(state.cards[id], { up: false, kn: true });
      stopGroup(state, at.grp);
      state.attempt = null;
      return `couldn’t get past ${c.name}. It stays under the mission, and ${team} is stopped`;
    }
    if (a.how === 'out') { (state.cards[at.loc].foul ||= []).push(state.cards[id].o); putAway(state, [id], 'out'); return `removed the mis-seeded ${c.name} from play`; }
    if (a.how === 'done' && points > 0 && a.points !== false) {
      putAway(state, [id], 'bonus');
      place(state, [id], `bonus:${seat}`); // whoever earned it keeps it, not whoever owns it
      state.score[seat] += points;
      return `overcame ${c.name} and scored ${points} points (now ${state.score[seat]})`;
    }
    putAway(state, [id], 'discard');
    if (a.how === 'stop') { stopGroup(state, at.grp); state.attempt = null; return `was stopped by ${c.name}, which is discarded`; }
    return `resolved ${c.name}`;
  },

  solve(state, seat, a, env) {
    const at = attempting(state, seat);
    if (at.cur) fail('Deal with the card that’s showing first.');
    const mission = env.catalog.get(state.cards[at.loc].c), seeds = state.zones[`seeds:${at.loc}`] || [];
    const points = whole(a.points ?? num(mission.points), -500, 500);
    const verdict = judgeSolve(state, at.seat, env.catalog);
    if (/^\d+$/.test(mission.points || '') && points !== num(mission.points)) verdict.rule.push(`${mission.name} is worth ${mission.points} points.`);
    const warn = gate(a, verdict);
    seat = at.seat;
    const found = seeds.filter((id) => state.cards[id].up);
    state.cards[at.loc].solved = seat;
    state.score[seat] += points;
    if (found.length) place(state, found, at.grp);
    for (const id of found) if (typeOf(state, env, id) === 'Artifact' && state.cards[id].o !== seat) { state.cards[id].home ??= state.cards[id].o; state.cards[id].o = seat; }
    state.attempt = null;
    state.last = [at.loc, ...found];
    say(state, seat, `${state.seats[seat].name} solved ${mission.name} for ${points} points (now ${state.score[seat]})${found.length ? `, earning ${namesOf(state, env, found, () => true)}` : ''}!`, { warn, big: true });
    return null;
  },

  endAttempt(state, seat, a, env) {
    const at = attempting(state, seat);
    const warn = gate(a, judgeEnd(state, env.catalog));
    if (at.cur) { place(state, [at.cur], `seeds:${at.loc}`); Object.assign(state.cards[at.cur], { up: false, kn: true }); }
    if (a.stop !== false) stopGroup(state, at.grp);
    state.attempt = null;
    return [`ended the mission attempt${a.stop !== false ? `, and ${groupName(state, env, at.grp)} is stopped` : ''}`, warn];
  },

  score(state, seat, a) {
    const who = a.seat === other(seat) ? other(seat) : seat, by = whole(a.by, -500, 500), why = text(a.why, 60);
    state.score[who] += by;
    return `${by < 0 ? 'took' : 'gave'} ${Math.abs(by)} points ${by < 0 ? 'from' : 'to'} ${state.seats[who].name}${why ? ` for ${why}` : ''} (now ${state.score[who]})`;
  },

  // Random selection: from a group, or a discard from a hand.
  random(state, seat, a, env) {
    if (a.hand === 0 || a.hand === 1) {
      const hand = pile(state, 'hand', a.hand);
      if (!hand.length) fail('That hand is empty.');
      const warn = byCard(state, a, 'Nobody discards from a hand unless a card says to.');
      const id = hand[Math.floor(env.random() * hand.length)], name = env.catalog.get(state.cards[id].c).name;
      putAway(state, [id], 'discard');
      state.last = [id];
      return [`discarded ${name} at random from ${state.seats[a.hand].name}’s hand`, warn];
    }
    if (!goodGroup(state, a.grp)) fail('Choose a group.');
    const ids = groupIds(state, a.grp).filter((id) => state.cards[id].up && typeOf(state, env, id) === 'Personnel');
    if (!ids.length) fail('There’s nobody there.');
    const id = ids[Math.floor(env.random() * ids.length)];
    state.last = [id];
    say(state, seat, `Random selection from ${groupName(state, env, a.grp)}: ${publicName(state, env, id)}.`, { big: true });
    return null;
  },

  // Turns over cards from the top of a side deck or draw deck, as a Q-Flash does.
  deal(state, seat, a, env) {
    const owner = a.seat === other(seat) ? other(seat) : seat, kind = a.pile === 'qdeck' ? 'qdeck' : 'deck';
    const ids = pile(state, kind, owner).slice(0, whole(a.n ?? 1, 1, 30));
    if (!ids.length) fail('There are no cards there.');
    const warn = byCard(state, a, 'Cards aren’t turned over from a deck unless a card says to.');
    place(state, ids, 'stage');
    for (const id of ids) state.cards[id].up = true;
    state.last = ids;
    return [`turned over ${namesOf(state, env, ids, () => true)} from ${state.seats[owner].name}’s ${kind === 'qdeck' ? 'Q-Continuum' : 'draw deck'}`, warn];
  },

  battle(state, seat, a, env) {
    if (state.battle) fail('There’s already a battle under way.');
    if (state.phase !== 'play') fail('The game isn’t in play.');
    const def = (id) => env.catalog.get(state.cards[id].c);
    if (a.kind === 'ship') {
      const ids = board(state, a.ids).filter((id) => ['Ship', 'Facility'].includes(def(id).type));
      const [target] = board(state, [a.target]);
      if (!ids.length || ids.includes(target)) fail('Choose ships and a target.');
      const warn = gate(a, judgeBattle(state, seat, { kind: 'ship', ids, target }, env.catalog));
      const shot = salvo(state, env, ids, target), foe = state.cards[target].o, loc = placeOf(state, state.cards[target].z);
      // Everything of theirs here that could shoot back. They choose whether to.
      const may = foe === seat ? [] : Object.keys(state.cards).filter((id) => state.cards[id].o === foe && inside(state.cards[id].z) && ['Ship', 'Facility'].includes(def(id).type) && placeOf(state, state.cards[id].z) === loc && zone(state.cards[id].z).kind !== 'seeds' && !canFire(state, env.catalog, id, id !== target));
      state.battle = { kind: 'ship', seat, ids, target, ...shot, may, back: may.length ? undefined : null, loc };
      state.step = 'orders';
      if (foe !== seat) state.counter = { seat: foe, loc };
      say(state, seat, `Battle! ${namesOf(state, env, ids, (id) => everyone(state, id))} (WEAPONS ${shot.weapons}) fires on ${publicName(state, env, target)} (SHIELDS ${shot.shields}): ${SHOTS[shot.result]}.`, { big: true, warn });
      return null;
    }
    if (!goodGroup(state, a.a) || !goodGroup(state, a.b)) fail('Choose two groups.');
    const warn = gate(a, judgeBattle(state, seat, { kind: 'away', a: a.a, b: a.b }, env.catalog));
    const side = (grp, who) => shuffled(groupIds(state, grp).filter((id) => state.cards[id].o === who && state.cards[id].up && def(id).type === 'Personnel' && (who !== seat || !state.cards[id].stop)), env);
    const A = side(a.a, seat), B = side(a.b, other(seat));
    if (!A.length || !B.length) fail('Both sides need personnel.');
    const rows = Array.from({ length: Math.max(A.length, B.length) }, (_, i) => {
      const x = A[i] || null, y = B[i] || null;
      const s = x ? num(def(x).strength) : 0, r = y ? num(def(y).strength) : 0;
      return { a: x, b: y, s, r, ra: x && y && r > s ? (r > s * 2 ? 'kill' : 'stun') : '', rb: x && y && s > r ? (s > r * 2 ? 'kill' : 'stun') : '' };
    });
    state.battle = { kind: 'away', seat, a: a.a, b: a.b, rows };
    state.step = 'orders';
    state.counter = { seat: other(seat), loc: placeOf(state, a.a) };
    say(state, seat, `Battle! ${groupName(state, env, a.a).replace(/^t/, 'T')} (${A.length}) fights ${groupName(state, env, a.b)} (${B.length}).`, { big: true, warn });
    return null;
  },

  // The defender shoots back at one of the attackers, or holds fire.
  fireBack(state, seat, a, env) {
    const b = state.battle;
    if (b?.kind !== 'ship' || b.back !== undefined) fail('There’s nothing to return fire at.');
    if (seat === b.seat && !state.solo) fail('That’s for your opponent to decide.');
    const foe = other(b.seat);
    if (!a.target) { b.back = null; say(state, foe, `${state.seats[foe].name} holds fire.`); return null; }
    if (!b.ids.includes(a.target)) fail('Return fire goes at one of the attackers.');
    b.back = { ids: b.may, target: a.target, ...salvo(state, env, b.may, a.target) };
    say(state, foe, `${namesOf(state, env, b.may, (id) => everyone(state, id))} (WEAPONS ${b.back.weapons}) returns fire on ${publicName(state, env, a.target)} (SHIELDS ${b.back.shields}): ${SHOTS[b.back.result]}.`, { big: true });
    return null;
  },

  // A card changed how one shot, or one fight, went.
  battleSet(state, seat, a) {
    if (state.battle?.kind === 'ship') {
      const shot = a.side === 'b' ? state.battle.back || fail('Nobody has returned fire.') : state.battle;
      shot.result = Object.hasOwn(SHOTS, a.result) ? a.result : fail('Choose what happened.');
      return `changed the result to ${SHOTS[shot.result]}`;
    }
    const row = state.battle?.rows?.[a.row] || fail('There’s no such fight.');
    const key = a.side === 'b' ? 'rb' : 'ra';
    row[key] = ['', 'stun', 'kill'].includes(a.result) ? a.result : '';
    return null;
  },

  battleEnd(state, seat, a, env) {
    const b = state.battle || fail('There’s no battle.');
    if (a.apply === false) gate(a, { rule: ['A battle can’t be called off once it’s begun.'] });
    else if (b.kind === 'ship' && b.back === undefined) fail(`${state.seats[other(b.seat)].name} decides first whether to return fire.`);
    state.battle = null;
    const live = (id) => id && Object.hasOwn(state.cards, id) && inside(state.cards[id].z);
    if (a.apply === false) return 'called off the battle';
    if (b.kind === 'ship') {
      const shots = [b, ...(b.back ? [b.back] : [])], out = [];
      for (const id of new Set(shots.flatMap((x) => [...x.ids, x.target]))) if (live(id)) { state.cards[id].stop = true; stopGroup(state, `on:${id}`); }
      // Both sides have fired before any damage is done.
      const fates = shots.filter((x) => x.result !== 'miss' && live(x.target)).map((x) => [x.target, x.result === 'direct' || state.cards[x.target].dmg]);
      for (const [id, dead] of fates) {
        out.push(`${publicName(state, env, id)} ${dead ? 'destroyed' : 'damaged'}`);
        if (!dead) { state.cards[id].dmg = true; continue; }
        // Ships docked at a lost outpost are left in space.
        const docked = (state.zones[`on:${id}`] || []).filter((k) => typeOf(state, env, k) === 'Ship');
        if (docked.length) place(state, docked, state.cards[id].z);
        putAway(state, [id], 'discard');
      }
      return out.length ? `ended the battle: ${join(out)}` : 'ended the battle with no damage';
    }
    const total = (side, r, s) => b.rows.reduce((t, row) => t + (row[side] && !row[r] ? row[s] : 0), 0);
    const A = total('a', 'ra', 's'), B = total('b', 'rb', 'r');
    const dead = b.rows.flatMap((r) => [r.ra === 'kill' && r.a, r.rb === 'kill' && r.b]).filter(live);
    let lost = null;
    if (A !== B) {
      const side = A > B ? 'b' : 'a', r = A > B ? 'rb' : 'ra';
      const pool = b.rows.filter((row) => live(row[side]) && row[r] !== 'kill').map((row) => row[side]);
      if (pool.length) lost = pool[Math.floor(env.random() * pool.length)];
    }
    const all = [...dead, ...(lost ? [lost] : [])], names = all.length ? namesOf(state, env, all, () => true) : 'nobody';
    putAway(state, all, 'discard');
    stopGroup(state, b.a); stopGroup(state, b.b);
    const winner = A === B ? 'Nobody' : state.seats[A > B ? b.seat : other(b.seat)].name;
    say(state, seat, `${winner} won the battle, STRENGTH ${Math.max(A, B)} to ${Math.min(A, B)}. Killed: ${names}.`, { big: true });
    return null;
  },

  roll(state, seat, a, env) {
    const sides = whole(a.sides ?? 6, 2, 100), n = 1 + Math.floor(env.random() * sides);
    return sides === 2 ? `flipped a coin: ${n === 1 ? 'heads' : 'tails'}` : `rolled ${n} on a ${sides}-sided die`;
  },

  hold(state, seat) {
    state.hold = state.hold === seat ? null : seat;
    return state.hold === seat ? 'says: wait, I want to respond' : 'says: go ahead';
  },

  finish(state, seat, a) {
    if (!PHASES.includes(state.phase)) fail('The game isn’t being played.');
    const warn = a.concede ? undefined : gate(a, { rule: ['The game ends when someone reaches 100 points, or both draw decks run out. End it now only if you both agree.'] });
    state.phase = 'over'; state.attempt = null; state.battle = null;
    const [x, y] = state.score;
    state.winner = a.concede ? other(seat) : x === y ? null : x > y ? 0 : 1;
    say(state, seat, `${a.concede ? `${state.seats[seat].name} conceded. ` : ''}${state.winner === null ? 'The game is a draw' : `${state.seats[state.winner].name} wins`}, ${Math.max(x, y)} to ${Math.min(x, y)}.`, { big: true, warn });
    return null;
  },
};

// Whoever's attempt it is runs it. Playing both sides, either seat can.
function attempting(state, seat) {
  const at = state.attempt || fail('Nobody is attempting a mission.');
  if (at.seat !== seat && !state.solo) fail('That’s for your opponent to do.');
  return at;
}

const SHOTS = { direct: 'a direct hit', hit: 'a hit', miss: 'a miss' };
// WEAPONS against SHIELDS, as printed. A docked target gets half the facility's SHIELDS as well.
function salvo(state, env, ids, target) {
  const def = (id) => env.catalog.get(state.cards[id].c), host = zone(state.cards[target].z);
  const cover = host.kind === 'on' && def(host.id).type === 'Facility' ? Math.floor(num(def(host.id).shields) / 2) : 0;
  const weapons = ids.reduce((s, id) => s + num(def(id).weapons), 0), shields = num(def(target).shields || /SHIELDS=(\d+)/.exec(def(target).text || '')?.[1]) + cover;
  return { weapons, shields, cover, result: weapons > shields * 2 ? 'direct' : weapons > shields ? 'hit' : 'miss' };
}

function board(state, ids) {
  const list = [...new Set(Array.isArray(ids) ? ids : [])];
  if (!list.length) fail('Choose a card first.');
  for (const id of list) if (typeof id !== 'string' || !Object.hasOwn(state.cards, id) || !inside(state.cards[id].z)) fail('That card isn’t in play any more.');
  return list;
}

// Cards get new ids, so nobody can follow one through a shuffle.
function reshuffle(state, z, env) {
  const ids = (state.zones[z] || []).map((id) => {
    const fresh = newId(state, env);
    const { kn, ...card } = state.cards[id];
    state.cards[fresh] = card;
    delete state.cards[id];
    return fresh;
  });
  state.zones[z] = shuffled(ids, env);
}

export function act(state, seat, action, env) {
  if (!action || typeof action.t !== 'string' || !Object.hasOwn(ACTIONS, action.t)) fail('That isn’t something the game knows how to do.');
  if (state.phase === 'lobby') fail('The game hasn’t started.');
  if (state.phase === 'over' && !['look', 'unlook'].includes(action.t)) fail('The game is over.');
  state.last = [];
  const done = ACTIONS[action.t](state, seat, action, env);
  const [line, warn] = Array.isArray(done) ? done : [done];
  if (typeof line === 'string') say(state, seat, `${state.seats[seat].name} ${line}.`, { ...(warn && { warn }) });
  checkWin(state, env);
}

export { spanOf };
