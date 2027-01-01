import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkDeck, checkRequires, checkStaffing, parseRequires, skillsOf, teamOf } from '../play/shared/catalog.js';
import { act, createState, sit, view } from '../play/shared/engine.js';
import { clean, judge, spanBetween } from '../play/shared/rules.js';
import { STARTERS } from '../play/shared/starters.js';
import { isPile } from '../play/shared/zones.js';
import { catalog, seededRandom, sound } from './table.mjs';

const env = (seed = 7) => ({ catalog, random: seededRandom(seed) });
const [fed, kli, rom] = STARTERS;

const find = (s, id, seat) => Object.keys(s.cards).find((k) => s.cards[k].c === id && (seat === undefined || s.cards[k].o === seat));

function start(e = env(), opts = {}) {
  const s = createState(opts);
  sit(s, 0, { name: 'Ann', deck: fed }, e);
  sit(s, 1, { name: 'Bo', deck: kli }, e);
  return s;
}
function toPlay(e = env(), opts) {
  const s = start(e, opts);
  while (s.phase === 'mission') act(s, s.turn, { t: 'move', ids: [s.zones[`mis:${s.turn}`][0]], to: 'line', index: -1 }, e);
  act(s, s.turn, { t: 'pass' }, e); act(s, s.turn, { t: 'pass' }, e);
  for (let i = 0; i < 2; i++) {
    const seat = s.turn, post = find(s, seat ? 'klingon-outpost-pl' : 'federation-outpost-pl', seat);
    const loc = s.zones.line.find((m) => catalog.get(s.cards[m].c).attempt?.includes(seat ? '[Klingon]' : '[Federation]') && !/homeworld/i.test(catalog.get(s.cards[m].c).lore));
    act(s, seat, { t: 'move', ids: [post], to: `sp:${loc}:${seat}` }, e);
  }
  act(s, s.turn, { t: 'pass' }, e); act(s, s.turn, { t: 'pass' }, e);
  assert.equal(s.phase, 'play');
  return s;
}

test('starter decks are legal and can solve their missions', () => {
  for (const d of STARTERS) {
    for (const ids of Object.values(d.cards)) for (const id of Object.keys(ids)) assert.ok(catalog.has(id), id);
    assert.deepEqual(checkDeck(d, catalog), [], d.name);
    const team = teamOf(Object.keys(d.cards.draw).map((id) => catalog.get(id)));
    for (const id of Object.keys(d.cards.missions)) {
      const m = catalog.get(id);
      assert.ok(checkRequires(m.requires, team).some((alt) => alt.every((t) => t.ok)), `${d.name}: ${m.name}`);
      assert.ok([...team.aff].some((a) => m.attempt.includes(`[${a}]`)), `${d.name} can attempt ${m.name}`);
    }
  }
});

test('skills, requirements and staffing read the way the cards say', () => {
  assert.equal(skillsOf(catalog.get('beverly-crusher-pl')).get('MEDICAL'), 2);
  assert.equal(skillsOf(catalog.get('data-pl')).get('ENGINEER'), 1);
  assert.deepEqual(parseRequires('Youth x3 + (Diplomacy x2 OR Discard 2 Youth)'), [['Youth x3', 'Diplomacy x2'], ['Youth x3', 'Discard 2 Youth']]);
  const team = teamOf(['jean-luc-picard-pl', 'data-pl'].map((id) => catalog.get(id)));
  assert.equal(team.cunning, 20);
  assert.equal(checkRequires('CUNNING>32 OR Data', team)[1][0].ok, true);
  const ship = catalog.get('u-s-s-enterprise-pl'), p = (id) => catalog.get(id);
  assert.equal(checkStaffing(ship, [p('data-pl'), p('mendon-pl')]).ok, false);
  assert.equal(checkStaffing(ship, [p('mendon-pl'), p('taitt-pl'), p('data-pl')]).ok, true);
  assert.equal(checkStaffing(ship, [p('mendon-pl'), p('taitt-pl'), p('taurik-pl')]).ok, false);
  assert.equal(checkStaffing(p('runabout-pl'), [p('calloway-pl')]).ok, true);
  assert.equal(checkStaffing(p('runabout-pl'), [p('gowron-pl')]).ok, false);
});

test('seeding goes through its phases and into play', () => {
  const s = toPlay();
  sound(s);
  assert.equal(s.zones['hand:0'].length, 7);
  assert.equal(s.zones['hand:1'].length, 7);
  assert.ok(s.zones.line.length >= 11);
  assert.equal(s.turn, s.first);
  assert.equal(s.zones['seed:0'].length, 0);
  assert.ok(s.zones['out:0'].length > 0);
  assert.ok(view(s, 1).zones['out:0'].every((id) => !view(s, 1).cards[id].c), 'unused seeds stay secret');
  assert.ok(view(s, 0).zones['out:0'].every((id) => view(s, 0).cards[id].c));
});

test('seeding alternates, unless both seed at once', () => {
  const e = env(), s = start(e);
  const first = s.turn;
  act(s, first, { t: 'move', ids: [s.zones[`mis:${first}`][0]], to: 'line' }, e);
  assert.equal(s.turn, 1 - first);
  const f = start(env(), { fast: true });
  while (f.phase === 'mission') act(f, f.turn, { t: 'move', ids: [f.zones[`mis:${f.turn}`][0]], to: 'line' }, e);
  act(f, 0, { t: 'pass' }, e);
  assert.equal(f.phase, 'dilemma');
  act(f, 1, { t: 'pass' }, e);
  assert.equal(f.phase, 'facility');
});

test('neither player is sent the other’s hidden cards', () => {
  const e = env(), s = start(e);
  while (s.phase === 'mission') act(s, s.turn, { t: 'move', ids: [s.zones[`mis:${s.turn}`][0]], to: 'line' }, e);
  const seat = s.turn, id = find(s, 'archer-pl', seat), m = s.zones.line.find((k) => catalog.get(s.cards[k].c).marks.includes('Planet'));
  act(s, seat, { t: 'move', ids: [id], to: `seeds:${m}` }, e);
  const art = s.zones[`seed:${1 - seat}`].find((k) => catalog.get(s.cards[k].c).type === 'Facility');
  assert.throws(() => act(s, 1 - seat, { t: 'move', ids: [art], to: `seeds:${m}` }, e), /mis-seed/);
  act(s, 1 - seat, { t: 'move', ids: [art], to: `seeds:${m}`, force: true }, e);
  assert.ok(view(s, 1 - seat).log.at(-1).warn, 'the seeder is told it’s a mis-seed');
  assert.equal(view(s, seat).log.at(-1).warn, undefined, 'their opponent isn’t: it’s a fair bluff');
  const them = view(s, 1 - seat), me = view(s, seat);
  assert.equal(them.cards[id].c, undefined);
  assert.equal(me.cards[id].c, 'archer-pl');
  assert.ok(!them.log.some((l) => /Archer/.test(l.text + (l.own || ''))));
  assert.ok(me.log.some((l) => /Archer/.test(l.text)));
  for (const v of [them, me]) for (const [k, c] of Object.entries(v.cards)) if (isPile(c.z) && c.o !== v.me) assert.fail(`${k} leaked from ${c.z}`);
  assert.equal(them.counts[`deck:${seat}`], s.zones[`deck:${seat}`].length);
  assert.equal(them.zones[`deck:${seat}`].length, 0);
});

test('a turn: report, fly, attempt, solve, draw', () => {
  const e = env(), s = toPlay(e), seat = s.turn;
  const crew = seat ? ['gowron-pl', 'kurn-pl', 'kahless-pl', 'k-mpec-pl'] : ['jean-luc-picard-pl', 'data-pl', 'mendon-pl', 'sarek-pl'];
  const shipId = seat ? 'i-k-c-bortas-pl' : 'u-s-s-enterprise-pl';
  const ids = [...crew, shipId].map((c) => find(s, c, seat)), ship = ids.at(-1);
  // Stack the hand, as if they'd been drawn.
  for (const id of ids) { const z = s.zones[s.cards[id].z]; z.splice(z.indexOf(id), 1); s.zones[`hand:${seat}`].push(id); s.cards[id].z = `hand:${seat}`; }
  const post = Object.keys(s.cards).find((k) => s.cards[k].o === seat && /outpost/.test(s.cards[k].c));
  act(s, seat, { t: 'move', ids: [ship], to: `on:${post}` }, e);
  assert.equal(s.plays, 1);
  assert.equal(s.log.at(-1).warn, undefined);
  assert.throws(() => act(s, seat, { t: 'move', ids: ids.slice(0, 4), to: `on:${post}` }, e), (err) => err.may && /only one card each turn/.test(err.message));
  act(s, seat, { t: 'move', ids: ids.slice(0, 4), to: `on:${post}`, force: true }, e);
  assert.match(s.log.at(-1).warn[0], /Said a card allows it/);
  act(s, seat, { t: 'move', ids: ids.slice(0, 4), to: `on:${ship}` }, e);
  const loc = s.cards[post].z.split(':')[1];
  act(s, seat, { t: 'move', ids: [ship], to: `sp:${loc}:${seat}` }, e);
  assert.equal(s.cards[ship].used, undefined);
  const i = s.zones.line.indexOf(loc), next = s.zones.line[i + 1] || s.zones.line[i - 1];
  act(s, seat, { t: 'move', ids: [ship], to: `sp:${next}:${seat}` }, e);
  assert.equal(s.cards[ship].used, spanBetween(s, catalog, loc, next));
  assert.deepEqual(s.zones[`on:${ship}`], ids.slice(0, 4), 'the crew goes along');

  // Two seeds: one they get past, and an artifact.
  const dil = find(s, 'archer-pl', 1 - seat), art = Object.keys(s.cards).find((k) => catalog.get(s.cards[k].c).type === 'Artifact');
  for (const id of [art, dil]) { const z = s.zones[s.cards[id].z]; z.splice(z.indexOf(id), 1); (s.zones[`seeds:${next}`] ||= []).push(id); s.cards[id].z = `seeds:${next}`; }
  act(s, seat, { t: 'move', ids: ids.slice(0, 4), to: `pl:${next}:${seat}` }, e);
  act(s, seat, { t: 'attempt', grp: `pl:${next}:${seat}`, force: true }, e);
  assert.throws(() => act(s, seat, { t: 'endTurn' }, e), /Finish the mission attempt/);
  act(s, seat, { t: 'reveal', force: true }, e);
  assert.equal(s.attempt.cur, dil);
  act(s, seat, { t: 'resolve', how: 'done' }, e);
  assert.equal(s.cards[dil].z, `discard:${1 - seat}`, 'dilemmas go to their owner’s discard pile');
  act(s, seat, { t: 'reveal', force: true }, e);
  act(s, seat, { t: 'solve', force: true }, e); // whatever mission this is
  assert.equal(s.score[seat], Number(catalog.get(s.cards[next].c).points));
  assert.equal(s.cards[art].z, `pl:${next}:${seat}`);
  const hand = s.zones[`hand:${seat}`].length;
  act(s, seat, { t: 'endTurn' }, e);
  assert.equal(s.zones[`hand:${seat}`].length, hand + 1);
  assert.equal(s.turn, 1 - seat);
  assert.equal(s.cards[ship].used, undefined);
  sound(s);

  // Losing the ship takes everyone aboard with it.
  act(s, seat, { t: 'move', ids: ids.slice(0, 4), to: `on:${ship}`, force: true }, e);
  act(s, seat, { t: 'move', ids: [ship], to: `discard:${seat}`, force: true }, e);
  assert.ok(ids.every((id) => s.cards[id].z === `discard:${seat}`));
  assert.equal(s.zones[`on:${ship}`], undefined);
  sound(s);
});

test('failing a dilemma leaves it there and stops the team', () => {
  const e = env(), s = toPlay(e), seat = s.turn, loc = s.zones.line[0];
  const who = find(s, seat ? 'gowron-pl' : 'data-pl', seat), dil = find(s, 'archer-pl', 1 - seat);
  for (const [id, to] of [[who, `pl:${loc}:${seat}`], [dil, `seeds:${loc}`]]) { const z = s.zones[s.cards[id].z]; z.splice(z.indexOf(id), 1); (s.zones[to] ||= []).push(id); s.cards[id].z = to; }
  s.cards[who].up = true;
  act(s, seat, { t: 'attempt', grp: `pl:${loc}:${seat}` }, e);
  act(s, seat, { t: 'reveal' }, e);
  act(s, seat, { t: 'resolve', how: 'stay' }, e);
  assert.equal(s.zones[`seeds:${loc}`].at(-1), dil);
  assert.equal(s.cards[who].stop, true);
  assert.equal(view(s, seat).cards[dil].c, 'archer-pl', 'both players know what it is now');
  sound(s);
});

test('moves that make no sense are refused', () => {
  const e = env(), s = toPlay(e), seat = s.turn, before = JSON.stringify(s);
  const theirs = s.zones[`hand:${1 - seat}`][0], deep = s.zones[`deck:${seat}`][3];
  for (const a of [{ t: 'move', ids: [theirs], to: 'stage' }, { t: 'move', ids: [deep], to: 'stage' }, { t: 'move', ids: ['constructor'], to: 'stage' },
    { t: 'move', ids: [s.zones[`hand:${seat}`][0]], to: 'pl:nowhere:0' }, { t: 'constructor' }, { t: 'solve' }, null]) assert.throws(() => act(s, seat, a, e));
  assert.equal(JSON.stringify({ ...s, last: [] }), JSON.stringify({ ...JSON.parse(before), last: [] }));
  const mine = s.zones[`hand:${seat}`][0];
  assert.throws(() => act(s, seat, { t: 'move', ids: [mine], to: `on:${mine}`, force: true }, e));
});

test('shuffling gives cards new ids', () => {
  const e = env(), s = toPlay(e), old = new Set(s.zones['deck:0']);
  assert.throws(() => act(s, 0, { t: 'shuffle', pile: 'deck' }, e), /unless a card says/);
  act(s, 0, { t: 'shuffle', pile: 'deck', force: true }, e);
  assert.ok(s.zones['deck:0'].every((id) => !old.has(id)));
  sound(s);
});

test('random play never loses a card', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const e = env(seed), s = toPlay(e), r = e.random, pick = (a) => a[Math.floor(r() * a.length)];
    for (let i = 0; i < 250; i++) {
      const seat = r() < 0.8 ? s.turn : 1 - s.turn, loc = pick(s.zones.line), all = Object.keys(s.cards).filter((k) => s.cards[k].z !== 'line');
      const to = pick([`sp:${loc}:${seat}`, `pl:${loc}:${seat}`, `seeds:${loc}`, `at:${loc}`, `table:${seat}`, 'stage', `hand:${seat}`, `deck:${seat}`, `discard:${seat}`, `out:0`, `on:${pick(all)}`]);
      const action = pick([{ t: 'move', ids: [pick(all), pick(all)], to }, { t: 'move', ids: [pick(all)], to }, { t: 'draw' }, { t: 'endTurn' }, { t: 'stop', ids: [pick(all)] }, { t: 'flip', ids: [pick(all)] },
        { t: 'attempt', grp: `pl:${loc}:${seat}` }, { t: 'reveal' }, { t: 'resolve', how: pick(['done', 'stay', 'stop', 'out']) }, { t: 'solve' }, { t: 'endAttempt' }, { t: 'look', pile: 'deck' }, { t: 'unlook', shuffle: true }, { t: 'random', hand: 0 }]);
      if (r() < 0.7) action.force = true;
      if (s.phase === 'over') break;
      const before = JSON.stringify(s);
      try { act(s, seat, action, e); } catch (err) { assert.ok(!(err instanceof TypeError), `${err.stack}\n${JSON.stringify(action)}`); Object.assign(s, JSON.parse(before)); }
      sound(s); view(s, 0); view(s, 1);
    }
  }
});

test('a seeded card can be taken back until play begins', () => {
  const e = env(), s = start(e);
  const go = (seat, a) => { act(s, seat, a, e); sound(s); }, line = () => s.zones.line;
  const mission = () => { const seat = s.turn, id = s.zones[`mis:${seat}`][0]; go(seat, { t: 'move', ids: [id], to: 'line', index: -1 }); return [seat, id]; };
  // A mission, after the other player has gone: it's placed again, then play passes back.
  const [one, first] = mission();
  mission();
  go(one, { t: 'unseed', id: first });
  assert.equal(s.turn, one); assert.equal(s.zones[`mis:${one}`][0], first); assert.equal(line().length, 1);
  while (s.phase === 'mission') mission();
  assert.equal(line().length + line().reduce((n, l) => n + (s.zones[`at:${l}`] || []).length, 0), 12);
  // A dilemma: the other player isn't told which.
  const seat = s.turn, other = 1 - seat;
  const dil = s.zones[`seed:${seat}`].find((id) => catalog.get(s.cards[id].c).type === 'Dilemma' && line().some((m) => clean(judge(s, seat, [id], `seeds:${m}`, catalog))));
  const spot = line().find((m) => clean(judge(s, seat, [dil], `seeds:${m}`, catalog))), name = catalog.get(s.cards[dil].c).name;
  go(seat, { t: 'move', ids: [dil], to: `seeds:${spot}` });
  assert.throws(() => act(structuredClone(s), other, { t: 'unseed', id: dil }, e), /own cards/);
  const host = line().find((m) => s.cards[m].o === seat && m === spot) || spot;
  assert.throws(() => act(structuredClone(s), s.cards[host].o, { t: 'unseed', id: host }, e), /taken back first/);
  // Even from the next phase.
  go(other, { t: 'pass' }); go(seat, { t: 'pass' });
  assert.equal(s.phase, 'facility');
  go(seat, { t: 'unseed', id: dil });
  assert.equal(s.phase, 'dilemma'); assert.equal(s.turn, seat); assert.equal(s.cards[dil].z, `seed:${seat}`);
  assert.ok(!JSON.stringify(view(s, other).log.slice(-2)).includes(name)); assert.ok(JSON.stringify(view(s, seat).log.slice(-2)).includes(name));
  assert.equal(view(s, other).cards[dil], undefined);
  // Seed it again and carry on into play, where it's too late.
  go(seat, { t: 'move', ids: [dil], to: `seeds:${spot}` });
  while (s.phase !== 'play') go(s.turn, { t: 'pass' });
  assert.throws(() => act(s, seat, { t: 'unseed', id: dil }, e), /has begun/);
});

test('an outpost destroyed by a card takes its people with it, but docked ships are left in space', () => {
  const e = env(), s = toPlay(e), seat = s.turn, post = Object.keys(s.cards).find((k) => s.cards[k].o === seat && catalog.get(s.cards[k].c).type === 'Facility');
  const give = (type) => { const id = Object.keys(s.cards).find((k) => s.cards[k].o === seat && /^(deck|hand)/.test(s.cards[k].z) && catalog.get(s.cards[k].c).type === type); const z = s.zones[s.cards[id].z]; z.splice(z.indexOf(id), 1); (s.zones[`on:${post}`] ||= []).push(id); Object.assign(s.cards[id], { z: `on:${post}`, up: true }); return id; };
  const ship = give('Ship'), who = give('Personnel'), space = s.cards[post].z;
  act(s, seat, { t: 'move', ids: [post], to: `discard:${seat}`, force: true }, e);
  sound(s);
  assert.equal(s.cards[ship].z, space); assert.equal(s.cards[who].z, `discard:${seat}`);
});
