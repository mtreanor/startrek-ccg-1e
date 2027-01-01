// What particular cards do, worked out by hand from what's printed on them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { view } from '../play/shared/engine.js';
import { targets } from '../play/shared/guide.js';
import { fxOf, hasFx, idle, live } from '../play/shared/live.js';
import { judge } from '../play/shared/rules.js';
import { catalog, deckOf, table } from './table.mjs';

const K = 0, F = 1, MISS = [['gault-i2pg', 'reopen-dig-i2pg', 'explore-black-cluster-pl', 'avert-danger-i2pg'], ['homeward-i2pg', 'cargo-rendezvous-i2pg', 'excavation-pl', 'survey-instability-i2pg']];
// Any cards at all, on a table where play has begun and it's the Klingon player's turn.
function playing(...extra) {
  const t = table([0, 1].map((k) => deckOf(String(k), [...MISS[k], 'klingon-outpost-pl', 'federation-outpost-pl', 'i-k-c-k-vort-pl', 'u-s-s-enterprise-pl', ...extra, ...extra, ...Array(20).fill(k ? 'simon-tarses-pl' : 'divok-pl')]))), { s } = t;
  for (const k of [0, 1]) { for (const z of ['seed', 'mis', 'hand']) s.zones[`deck:${k}`].push(...(s.zones[`${z}:${k}`] || []).splice(0)); for (const id of s.zones[`deck:${k}`]) s.cards[id].z = `deck:${k}`; }
  for (const k of [0, 1]) for (const m of MISS[k]) t.put(m, k, 'line');
  Object.assign(s, { phase: 'play', round: 3, turn: K, first: K });
  t.at = (c, seat, kind = 'pl') => `${kind}:${t.loc(c)}:${seat}`;
  t.post = [t.put('klingon-outpost-pl', K, t.at('gault-i2pg', K, 'sp')), t.put('federation-outpost-pl', F, t.at('homeward-i2pg', F, 'sp'))];
  t.ship = t.put('i-k-c-k-vort-pl', K, t.at('gault-i2pg', K, 'sp'));
  t.foe = t.put('u-s-s-enterprise-pl', F, t.at('gault-i2pg', F, 'sp'));
  t.play = (c, seat, to, more) => { const id = t.put(c, seat, `hand:${seat}`); t.act(seat, { t: 'move', ids: [id], to, ...more }); return id; };
  // Runs into a dilemma with the team at `grp`.
  t.face = (c, grp) => { const loc = t.loc('gault-i2pg'), id = t.put(c, F, `seeds:${loc}`); if (!s.attempt) t.act(K, { t: 'attempt', grp, force: true }); t.act(K, { t: 'reveal', force: true }); return id; };
  t.ok = (skip) => t.act(s.guide.seat, { t: 'doIt', skip });
  t.say = (v) => t.act(s.guide.q.who, { t: 'answer', v });
  t.end = () => { t.act(s.turn, { t: 'endTurn' }); while (s.guide && !s.guide.q) t.ok(); };
  t.live = (id) => live(s, catalog, id);
  return t;
}
const group = (t, where, ...cards) => cards.map((c) => t.put(c, K, where));
const gone = (t, id) => /^discard/.test(t.s.cards[id].z);

test('a dilemma that kills: the strongest dies, unless the team has what it asks for', () => {
  const t = playing('kle-eg-pl', 'gowron-pl', 'batrell-pl', 'dr-farek-pl', 'archer-pl'), { s } = t, grp = t.at('gault-i2pg', K);
  const [kleeg, gowron, batrell] = group(t, grp, 'kle-eg-pl', 'gowron-pl', 'batrell-pl'), sum = (id) => { const c = catalog.get(s.cards[id].c); return Number(c.integrity) + Number(c.cunning) + Number(c.strength); };
  const best = [kleeg, gowron, batrell].sort((a, b) => sum(b) - sum(a))[0];
  const d = t.face('archer-pl', grp);
  assert.equal(s.guide.q, null);
  assert.deepEqual(s.guide.ops.filter((o) => o.op === 'kill').map((o) => o.ids), [[best]]);
  assert.ok(!gone(t, best), 'nothing happens until it’s agreed');
  t.ok();
  assert.ok(gone(t, best)); assert.equal(s.cards[d].z, `discard:${F}`); assert.ok(s.attempt, 'the mission goes on');
});

test('a line can be left out, or the whole card done by hand', () => {
  const t = playing('kle-eg-pl', 'batrell-pl', 'archer-pl'), { s } = t, grp = t.at('gault-i2pg', K), people = group(t, grp, 'kle-eg-pl', 'batrell-pl');
  t.face('archer-pl', grp);
  if (s.guide.q) t.say([people[0]]); // they tie
  t.refused(F, { t: 'doIt' }, /opponent/);
  t.ok([s.guide.ops.findIndex((o) => o.op === 'kill')]);
  assert.ok(people.every((id) => !gone(t, id)));
  assert.match(s.log.at(-1).warn[0], /Left out by hand/);
  const d = t.face('archer-pl', grp);
  t.act(K, { t: 'byHand' });
  assert.equal(s.guide, null); assert.equal(s.attempt.cur, d);
  t.act(K, { t: 'resolve', how: 'done' });
  assert.ok(gone(t, d));
});

test('the opponent makes the choices that are theirs', () => {
  const t = playing('kle-eg-pl', 'batrell-pl', 'kurn-pl', 'chalnoth-pl'), { s } = t, grp = t.at('gault-i2pg', K), [a, b] = group(t, grp, 'kle-eg-pl', 'batrell-pl');
  t.face('chalnoth-pl', grp);
  assert.equal(s.guide.q.who, F); assert.deepEqual([...s.guide.q.from].sort(), [a, b].sort());
  t.refused(K, { t: 'answer', v: [a] }, /opponent/); t.refused(F, { t: 'answer', v: ['nobody'] }, /isn’t one of the choices/);
  t.say([b]); t.ok();
  assert.ok(gone(t, b) && !gone(t, a));
});

test('a countdown: Hyper-Aging kills at the end of the third full turn, unless cured', () => {
  for (const cured of [false, true]) {
    const t = playing('kle-eg-pl', 'batrell-pl', 'hyper-aging-pl', 'dr-farek-pl', 'mendon-pl', 'j-ddan-pl'), { s } = t, grp = t.at('gault-i2pg', K), people = group(t, grp, 'kle-eg-pl', 'batrell-pl');
    t.face('hyper-aging-pl', grp); while (s.guide) t.ok();
    assert.ok(people.every((id) => fxOf(s.cards[id]).some((f) => f.k === 'timer' || f.t)), 'everyone is marked');
    if (s.attempt) t.act(K, { t: 'endAttempt', force: true });
    // This turn doesn't count, so there are three more of Kay's to come.
    for (let i = 0; i < 6; i++) { t.end(); assert.ok(people.every((id) => !gone(t, id)), `alive after ${i + 1}`); }
    if (cured) { group(t, grp, 'dr-farek-pl', 'dr-farek-pl', 'mendon-pl', 'j-ddan-pl'); }
    const ok = cured && s.zones[grp].reduce((n, id) => n + (t.live(id).classification === 'MEDICAL' ? 1 : 0), 0) >= 2;
    t.end();
    if (!cured) assert.ok(people.every((id) => gone(t, id)), 'dead'); else if (ok) assert.ok(people.every((id) => !gone(t, id) && !fxOf(s.cards[id]).length), 'cured');
  }
});

test('Plasma Fire damages at the end of the next turn, and every turn after, until SECURITY', () => {
  const t = playing('plasma-fire-pl', 'kle-eg-pl', 'divok-pl'), { s } = t;
  t.play('plasma-fire-pl', K, `on:${t.foe}`);
  while (s.guide) t.ok();
  t.end(); assert.ok(!s.cards[t.foe].dmg, 'not yet');
  t.end(); assert.ok(s.cards[t.foe].dmg);
  const sec = [...catalog.values()].find((c) => c.type === 'Personnel' && c.classification === 'SECURITY' && /-pl$/.test(c.id) && c.aff.includes('Federation'));
  const t2 = playing('plasma-fire-pl', sec.id), f2 = t2.play('plasma-fire-pl', K, `on:${t2.foe}`);
  while (t2.s.guide) t2.ok();
  t2.put(sec.id, F, `on:${t2.foe}`); t2.end(); t2.end();
  assert.ok(!t2.s.cards[t2.foe].dmg && gone(t2, f2), 'SECURITY puts it out');
});

test('numbers and skills count everything in play, and stop counting when it goes', () => {
  const t = playing('klingon-disruptor-pl', 'kle-eg-pl', 'divok-pl', 'lower-decks-au', 'nutational-shields-pl', 'torin-pl', 'tricorder-pl'), { s } = t, grp = t.at('gault-i2pg', K), [a] = group(t, grp, 'kle-eg-pl'), base = Number(catalog.get('kle-eg-pl').strength);
  const gun = t.put('klingon-disruptor-pl', K, grp), gun2 = t.put('klingon-disruptor-pl', K, grp);
  assert.equal(t.live(a).strength, base + 4, 'cumulative');
  const decks = t.put('lower-decks-au', K, `table:${K}`), [u] = group(t, grp, 'divok-pl'), d = catalog.get('divok-pl');
  assert.equal(d.uni, 'Universal');
  assert.equal(t.live(u).integrity, Number(d.integrity) + 2); assert.equal(t.live(u).strength, Number(d.strength) + 6);
  t.act(F, { t: 'mute', id: decks }); assert.equal(Number(t.live(u).integrity), Number(d.integrity), 'switched off without moving it');
  t.act(F, { t: 'mute', id: decks }); assert.equal(Number(t.live(u).integrity), Number(d.integrity) + 2);
  t.act(K, { t: 'move', ids: [gun, gun2], to: `discard:${K}`, force: true });
  assert.equal(t.live(a).strength, base + (catalog.get('kle-eg-pl').uni === 'Universal' ? 2 : 0));
});

test('statuses by hand: either player can add, change and remove one', () => {
  const t = playing('kle-eg-pl'), { s } = t, [a] = group(t, `on:${t.ship}`, 'kle-eg-pl');
  t.act(F, { t: 'addStatus', ids: [a], k: 'stun', time: { w: 'end', seat: null, n: 2 }, say: 'phaser on stun' });
  assert.ok(idle(s.cards[a])); assert.match(s.log.at(-1).text, /Stunned: phaser on stun/);
  t.refused(K, { t: 'move', ids: [a], to: t.at('gault-i2pg', K) }, /stunned/);
  t.end(); assert.ok(hasFx(s.cards[a], 'stun')); t.end(); assert.ok(!idle(s.cards[a]), 'gone after two turns');
  t.act(K, { t: 'addStatus', ids: [a], k: 'stat', s: { strength: 3 } });
  assert.equal(t.live(a).strength, Number(catalog.get('kle-eg-pl').strength) + 3);
  const [f] = s.cards[a].fx;
  t.refused(K, { t: 'setStatus', id: a, i: f.i, n: 4 }, /no time limit/);
  t.act(F, { t: 'dropStatus', id: a, i: f.i }); assert.equal(s.cards[a].fx, undefined);
  t.refused(K, { t: 'addStatus', ids: [a], k: 'constructor' }, /Choose a status/);
});

test('interrupts are played in the middle, aimed only at what their text allows', () => {
  const t = playing('kle-eg-pl', 'asteroid-sanctuary-pl', 'amanda-rogers-pl', 'kevin-uxbridge-pl', 'loss-of-orbital-stability-pl', 'temporal-rift-pl', 'red-alert-pl', 'crosis-pl'), { s } = t, [man] = group(t, t.at('gault-i2pg', K), 'kle-eg-pl'), gault = t.loc('gault-i2pg');
  const space = t.put('asteroid-sanctuary-pl', K, `hand:${K}`), amanda = t.put('amanda-rogers-pl', K, `hand:${K}`), crosis = t.put('crosis-pl', K, `hand:${K}`), orbit = t.put('loss-of-orbital-stability-pl', K, `hand:${K}`);
  const j = (id, to) => judge(view(s, K), K, [id], to, catalog), on = (id) => targets(view(s, K), catalog, K, id);
  for (const id of [space, amanda, crosis, orbit]) { for (const to of [`on:${man}`, `at:${gault}`, `table:${K}`]) { const r = j(id, to); assert.ok(r.never.length + r.hard.length + r.rule.length, `${s.cards[id].c} to ${to}`); } assert.deepEqual(j(id, 'stage'), { never: [], rule: [], ...j(id, 'stage') }); assert.equal(j(id, 'stage').rule.length, 0); }
  assert.match([...j(space, `on:${man}`).hard, ...j(space, `on:${man}`).rule][0], /is played on a/);
  assert.match([...j(amanda, `on:${man}`).hard, ...j(amanda, `on:${man}`).rule][0], /middle of the table/);
  assert.equal(on(amanda), null); assert.deepEqual(on(crosis), [], 'no Rogue Borg to play it on');
  assert.deepEqual(on(space).sort(), [t.ship, t.foe].sort());
  // Dropped on a ship, it goes in the middle with the ship already chosen.
  t.act(K, { t: 'move', ids: [orbit], to: 'stage', at: t.foe });
  assert.equal(s.cards[orbit].z, 'stage'); assert.equal(s.guide.q, null); assert.equal(s.guide.on, t.foe);
  // Kevin Uxbridge lists the events there are, and destroys the one chosen.
  while (s.guide) t.ok();
  const red = t.put('red-alert-pl', F, `table:${F}`), kevin = t.play('kevin-uxbridge-pl', K, 'stage');
  if (s.guide.q) t.say([red]);
  t.ok(); assert.ok(gone(t, red) && gone(t, kevin));
});

test('Loss of Orbital Stability checks SHIELDS when the time comes, not before', () => {
  for (const weak of [false, true]) {
    const t = playing('loss-of-orbital-stability-pl'), { s } = t, orbit = t.play('loss-of-orbital-stability-pl', K, 'stage', { at: t.foe });
    while (s.guide) t.ok();
    assert.equal(s.cards[orbit].z, `on:${t.foe}`); assert.ok(hasFx(s.cards[t.foe], 'hold'));
    if (weak) t.act(K, { t: 'addStatus', ids: [t.foe], k: 'stat', s: { shields: -6 } });
    t.end(); assert.ok(!gone(t, t.foe)); t.end();
    assert.equal(gone(t, t.foe), weak); assert.ok(gone(t, orbit));
  }
});

test('Amanda Rogers stops an interrupt before it takes effect', () => {
  const t = playing('amanda-rogers-pl', 'loss-of-orbital-stability-pl', 'red-alert-pl'), { s } = t, red = t.put('red-alert-pl', F, `table:${F}`);
  t.put('amanda-rogers-pl', F, `hand:${F}`);
  const pallor = t.play('loss-of-orbital-stability-pl', K, 'stage', { at: t.foe });
  const amanda = t.play('amanda-rogers-pl', F, 'stage');
  assert.equal(s.guide.id, amanda, 'the answer is settled first');
  if (s.guide.q) t.say(s.guide.q.type === 'pick' ? [pallor] : s.guide.q.options[0][0]);
  t.ok();
  assert.ok(gone(t, pallor) && gone(t, amanda)); assert.equal(s.guide, null); assert.ok(!fxOf(s.cards[t.foe]).length); assert.ok(!gone(t, red));
});

test('Juliana Tainer, Mirasta Yale and Mordock', () => {
  const t = playing('juliana-tainer-qc', 'mirasta-yale-qc', 'mordock-qc'), { s } = t, grp = t.at('gault-i2pg', K), [j, m] = group(t, grp, 'juliana-tainer-qc', 'mirasta-yale-qc');
  t.act(K, { t: 'use', id: j }); while (s.guide) t.ok();
  assert.equal(s.score[K], 0); assert.ok(s.cards[j].stop); assert.equal(t.live(j).cunning, 11); assert.equal(t.live(j).strength, 8);
  t.refused(K, { t: 'use', id: j }, /once each game/);
  assert.equal(s.extra[K], 5); t.act(K, { t: 'move', ids: [m], to: `discard:${K}`, force: true }); assert.equal(s.extra[K], 0);
});

test('neither player is shown more than they should be while a card is worked through', () => {
  const t = playing('palor-toff-alien-trader-pl', 'betazoid-gift-box-pl', 'kle-eg-pl'), { s } = t;
  const box = t.put('betazoid-gift-box-pl', K, `hand:${K}`);
  t.act(K, { t: 'move', ids: [box], to: 'stage', force: true });
  assert.equal(s.guide.q.type, 'pick');
  const mine = view(s, K), theirs = view(s, F);
  assert.ok(mine.guide.q.from.every((id) => mine.cards[id].c)); assert.equal(theirs.guide.q.from, undefined);
  for (const id of s.zones[`deck:${K}`]) assert.equal(theirs.cards[id]?.c, undefined);
  const names = mine.guide.q.from.map((id) => catalog.get(s.cards[id].c).name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)), 'not in the deck’s order');
});

test('a game saved before any of this opens and plays on', () => {
  const t = playing('kle-eg-pl', 'archer-pl'), { s } = t;
  for (const k of ['guides', 'guide', 'today', 'extra', 'tally', 'beamed', 'skip', 'again', 'fxn']) delete s[k];
  view(s, K); t.end(); t.end();
  assert.equal(s.turn, K);
});
