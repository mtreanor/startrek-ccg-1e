// Whole games, seeding to the end, by a simple robot that may only make legal moves.
// It never waives a rule, so if the table refused something a game needs, it would stall.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkRequires, checkStaffing, teamOf } from '../play/shared/catalog.js';
import { CARDS } from '../play/shared/cards/index.js';
import { act, view } from '../play/shared/engine.js';
import { clean, judge, judgeAttempt, judgeBattle, judgeSolve, misseed, rangeLeft, spanBetween } from '../play/shared/rules.js';
import { STARTERS } from '../play/shared/starters.js';
import { inside, placeOf, zone } from '../play/shared/zones.js';
import { catalog, seededRandom, sound, table } from './table.mjs';

// Things that must be true of any table, whoever moved last.
function lawful(s, at) {
  for (const [id, card] of Object.entries(s.cards)) {
    const c = catalog.get(card.c), z = zone(card.z), host = z.kind === 'on' ? catalog.get(s.cards[z.id].c).type : '', say = `${c.name} at ${card.z} ${at}`;
    if (!inside(card.z) || z.kind === 'stage' || z.kind === 'seeds') continue;
    if (c.type === 'Personnel' || c.type === 'Equipment') assert.ok(z.kind === 'pl' || ['Ship', 'Facility'].includes(host), say);
    if (c.type === 'Ship') assert.ok(z.kind === 'sp' || host === 'Facility', say);
    if (c.type === 'Facility') assert.equal(z.kind, 'sp', say);
    if (c.type === 'Mission') assert.ok(card.z === 'line' || z.kind === 'at', say);
    if (z.kind === 'pl') assert.ok(catalog.get(s.cards[z.loc].c).marks.some((m) => m.includes('Planet')), say);
    if (c.type === 'Dilemma') assert.ok(['at', 'on', 'table'].includes(z.kind) && CARDS[c.name], say); // some stay in play
  }
}

function playOut(decks, seed) {
  const r = seededRandom(seed), t = table(decks, { first: seed % 2, random: r }), { s, env } = t;
  const pick = (a) => a[Math.floor(r() * a.length)], def = (id) => catalog.get(s.cards[id]?.c), ids = (z) => s.zones[z] || [];
  const stats = { moves: 0, solved: 0, battles: 0, faced: 0, flights: 0, guided: 0 };
  const go = (seat, a) => { act(s, seat, a, env); stats.moves++; sound(s); lawful(s, `after ${JSON.stringify(a)}`); };
  // Does what the game says each card does, with any choices made at random.
  const settle = () => {
    for (let i = 0; s.guide && s.phase === 'play'; i++) {
      assert.ok(i < 200, `${def(s.guide.id)?.name} never ends`);
      const { q, seat } = s.guide, n = (k) => Math.floor(r() * k), mix = (l) => [...l].sort(() => r() - 0.5);
      if (q) go(q.who, { t: 'answer', v: q.type === 'pick' ? mix(q.from).slice(0, q.upTo ? 1 + n(q.n) : q.n) : q.type === 'ask' ? q.options[n(q.options.length)][0] : q.type === 'choose' ? mix(q.options).slice(0, q.n) : q.type === 'num' ? q.min + n(q.max - q.min + 1) : undefined });
      else go(seat, { t: 'doIt' });
    }
  };
  const can = (seat, cards, to, more) => clean(judge(view(s, seat), seat, cards, to, catalog, more));
  const move = (seat, cards, to) => can(seat, cards, to) && (go(seat, { t: 'move', ids: cards, to }), settle(), true);

  while (s.phase === 'doorway') go(s.turn, { t: 'pass' });
  while (s.phase === 'mission') go(s.turn, { t: 'move', ids: [s.zones[`mis:${s.turn}`][0]], to: 'line', index: r() < 0.5 ? 0 : -1 });
  while (s.phase === 'dilemma') {
    const seat = s.turn, card = ids(`seed:${seat}`).find((id) => ['Dilemma', 'Artifact'].includes(def(id).type));
    const art = card && def(card).type === 'Artifact', spots = card ? s.zones.line.filter((m) => (s.cards[m].o === seat) === art && can(seat, [card], `seeds:${m}`)) : [];
    if (spots.length) { const m = pick(spots); assert.equal(misseed(def(card), def(m)), ''); go(seat, { t: 'move', ids: [card], to: `seeds:${m}` }); } else go(seat, { t: 'pass' });
  }
  while (s.phase === 'facility') {
    const seat = s.turn, card = ids(`seed:${seat}`).find((id) => def(id).type === 'Facility');
    const spots = card ? s.zones.line.filter((m) => can(seat, [card], `sp:${m}:${seat}`)) : [];
    if (spots.length) go(seat, { t: 'move', ids: [card], to: `sp:${pick(spots)}:${seat}` }); else go(seat, { t: 'pass' });
  }

  const active = (grp) => ids(grp).filter((id) => s.cards[id].up && !s.cards[id].stop);
  const team = (grp) => teamOf(active(grp).map(def));
  const ready = (m, tm) => checkRequires(def(m).requires, tm).some((alt) => alt.every((x) => x.ok));

  // Faces everything under a mission. Luck decides how each dilemma goes.
  function attempt(seat, grp) {
    const loc = placeOf(s, grp);
    go(seat, { t: 'attempt', grp });
    while (s.attempt) {
      if (ids(`seeds:${loc}`).some((id) => !s.cards[id].up) && team(grp).count && clean(judgeAttempt({ ...s, attempt: null }, seat, grp, catalog))) {
        go(seat, { t: 'reveal' });
        if (!s.attempt.cur) continue;
        stats.faced++;
        if (r() < 0.75) { const had = s.guide; settle(); if (had) stats.guided++; if (s.phase !== 'play') return; if (!s.attempt?.cur) continue; }
        const luck = r(), there = active(grp).filter((id) => def(id).type === 'Personnel');
        if (luck < 0.25) go(seat, { t: 'move', ids: [pick(there)], to: `discard:${seat}` });
        go(seat, { t: 'resolve', how: luck < 0.8 ? 'done' : luck < 0.9 ? 'stop' : 'stay' });
      } else if (clean(judgeSolve(s, seat, catalog))) {
        go(seat, { t: 'solve' });
        settle();
        stats.solved++;
        if (s.phase !== 'play') return;
        for (const id of [...ids(grp)]) if (def(id)?.type === 'Artifact' && !/use as equipment/i.test(def(id).text)) go(seat, { t: 'move', ids: [id], to: /in hand until/i.test(def(id).text) ? `hand:${seat}` : 'stage' });
        settle();
        if (s.zones.stage?.length) go(seat, { t: 'move', ids: [...s.zones.stage], to: `discard:${seat}` });
      } else go(seat, { t: 'endAttempt', stop: false });
      if (s.phase !== 'play') return;
    }
  }

  for (let turns = 0; s.phase === 'play'; turns++) {
    assert.ok(turns < 200, `the game stalled: ${s.score}`);
    const seat = s.turn, mine = (type) => Object.keys(s.cards).filter((id) => s.cards[id].o === seat && inside(s.cards[id].z) && def(id).type === type);
    const post = mine('Facility')[0], home = post && placeOf(s, s.cards[post].z);
    // A card: a ship if there isn't one, then people.
    const hand = [...ids(`hand:${seat}`)], ships = mine('Ship').length;
    const want = (id) => ({ Ship: ships < 2 ? 3 : 0.5, Personnel: 2, Equipment: 1 })[def(id).type] || 0;
    hand.sort((a, b) => want(b) - want(a));
    if (post && !hand.some((id) => want(id) && move(seat, [id], `on:${post}`))) hand.find((id) => def(id).type === 'Event' && move(seat, [id], `table:${seat}`));

    for (const ship of mine('Ship')) {
      if (s.phase !== 'play' || !s.cards[ship] || !inside(s.cards[ship].z) || s.cards[ship].stop) continue;
      let at = placeOf(s, s.cards[ship].z);
      const people = (z) => active(z).filter((id) => ['Personnel', 'Equipment'].includes(def(id).type) && s.cards[id].o === seat);
      if (people(`pl:${at}:${seat}`).length) move(seat, people(`pl:${at}:${seat}`), `on:${ship}`);
      if (at === home) for (const id of people(`on:${post}`)) move(seat, [id], `on:${ship}`);
      const crew = people(`on:${ship}`);
      if (!checkStaffing(def(ship), crew.map(def)).ok) continue;
      const worth = s.zones.line.filter((m) => s.cards[m].solved === undefined && ready(m, teamOf(crew.map(def))) && spanBetween(s, catalog, at, m, seat) <= rangeLeft(s, catalog, ship));
      const goal = pick(worth) || (r() < 0.4 && home) || pick(s.zones.line);
      if (goal !== at || zone(s.cards[ship].z).kind === 'on') { if (!move(seat, [ship], `sp:${goal}:${seat}`)) continue; stats.flights++; at = goal; }
      // Shoot at anything here that can legally be shot at.
      const foe = Object.keys(s.cards).find((id) => s.cards[id].o !== seat && def(id).type === 'Ship' && inside(s.cards[id].z) && placeOf(s, s.cards[id].z) === at);
      if (foe && clean(judgeBattle(s, seat, { kind: 'ship', ids: [ship], target: foe }, catalog))) {
        go(seat, { t: 'battle', kind: 'ship', ids: [ship], target: foe });
        if (s.battle.back === undefined) go(1 - seat, { t: 'fireBack', target: r() < 0.8 ? ship : null });
        go(seat, { t: 'battleEnd' });
        settle();
        stats.battles++;
        continue;
      }
      if (s.cards[at].solved !== undefined || !worth.includes(at)) continue;
      const down = `pl:${at}:${seat}`, surface = def(at).marks.some((m) => m === 'Planet');
      if (surface && !move(seat, people(`on:${ship}`), down)) for (const id of people(`on:${ship}`)) move(seat, [id], down);
      const grp = surface ? down : `on:${ship}`;
      if (clean(judgeAttempt(s, seat, grp, catalog))) attempt(seat, grp);
      if (s.phase !== 'play') break;
    }
    if (s.phase === 'play') go(seat, { t: 'endTurn' });
    settle();
  }
  assert.ok(!s.log.some((l) => l.warn));
  return { ...stats, rounds: s.round, score: s.score };
}

test('whole games play to the end on legal moves alone', () => {
  const all = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let seed = 1; seed <= 4; seed++) all.push(playOut([STARTERS[i], STARTERS[j]], seed * 31 + i * 7 + j));
  const sum = (k) => all.reduce((a, g) => a + g[k], 0);
  if (process.env.SHOW) { console.table(all); }
  assert.ok(sum('solved') > 20 && sum('faced') > 50 && sum('battles') > 5, JSON.stringify({ solved: sum('solved'), faced: sum('faced'), battles: sum('battles') }));
  assert.ok(all.filter((g) => Math.max(...g.score) >= 100).length >= 3, 'some are won on points');
});
