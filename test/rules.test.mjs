// One test for each rule the table enforces. "never" can't be waived; the rest say
// `may`, and go through if the player says a card allows it. `hard` ones say no known
// card does, and still go through if the player insists.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judge } from '../play/shared/rules.js';
import { view } from '../play/shared/engine.js';
import { catalog, deckOf, table } from './table.mjs';

const K = 0, F = 1;
const KMISS = ['gault-i2pg', 'reopen-dig-i2pg', 'reported-activity-i2pg', 'avert-danger-i2pg', 'explore-black-cluster-pl', 'cloaked-mission-pl'];
const FMISS = ['homeward-i2pg', 'cargo-rendezvous-i2pg', 'survey-instability-i2pg', 'investigate-shattered-space-pl', 'excavation-pl', 'tarchannen-study-qc'];
const PEOPLE_K = ['gowron-pl', 'kurn-pl', 'batrell-pl', 'kle-eg-pl', 'kromm-pl', 'b-ijik-pl', 'torin-pl', 'dr-farek-pl', 'i-k-c-k-vort-pl', 'i-k-c-k-vort-pl', 'i-k-c-bortas-pl', 'klingon-disruptor-pl', 'red-alert-pl', 'spacedock-pl', 'kevin-uxbridge-pl', 'wormhole-pl', 'wormhole-pl',
  'plasma-fire-pl', 'treaty-federation-klingon-pl', 'atmospheric-ionization-pl', 'gowron-pl', 'where-no-one-has-gone-before-pl', 'the-traveler-transcendence-pl', 'klingon-outpost-pl', 'klingon-outpost-pl', 'archer-pl', 'archer-pl', 'null-space-pl', 'horga-hn-pl', 'kurlan-naiskos-pl', 'mot-s-advice-au', 'data-s-head-au', 'vekor-pl'];
const PEOPLE_F = ['jean-luc-picard-pl', 'data-pl', 'taitt-pl', 'mendon-pl', 'hannah-bates-pl', 'leah-brahms-pl', 'dr-leah-brahms-pl', 'runabout-pl', 'u-s-s-enterprise-pl', 'u-s-s-nebula-pl', 'federation-outpost-pl', 'archer-pl', 'tox-uthat-pl', 'res-q-pl', 'kevin-uxbridge-pl', 'alternate-universe-door-au', 'q-flash-qc', 'neutral-outpost-au', 'spacedock-pl', 'taurik-pl', 'calloway-pl', 'thought-maker-pl'];
const fill = (c) => Array.from({ length: 24 }, () => c);

const fresh = () => table([deckOf('K', [...KMISS, ...PEOPLE_K, ...fill('divok-pl')]), deckOf('F', [...FMISS, ...PEOPLE_F, ...fill('simon-tarses-pl')])]);
// Play has begun, it's the Klingon's turn, and each side has an outpost. Hands are empty.
function playing() {
  const t = fresh(), { s } = t;
  for (const m of [KMISS, FMISS]) for (const c of m) t.put(c, m === KMISS ? K : F, 'line');
  for (const seat of [K, F]) { s.zones[`hand:${seat}`] = []; s.zones[`deck:${seat}`].push(...s.zones[`seed:${seat}`].splice(0)); for (const id of s.zones[`deck:${seat}`]) s.cards[id].z = `deck:${seat}`; }
  Object.assign(s, { phase: 'play', round: 1, turn: K, first: K });
  t.at = (c, seat, kind) => `${kind || 'pl'}:${t.loc(c)}:${seat}`;
  t.kpost = t.put('klingon-outpost-pl', K, t.at('gault-i2pg', K, 'sp'));
  t.fpost = t.put('federation-outpost-pl', F, t.at('cargo-rendezvous-i2pg', F, 'sp'));
  t.kship = (to = t.at('gault-i2pg', K, 'sp')) => t.put('i-k-c-k-vort-pl', K, to);
  t.mv = (ids, to, more) => ({ t: 'move', ids: [ids].flat(), to, ...more });
  t.never = (seat, action, why) => { assert.equal(t.refused(seat, action, why).may, undefined, 'can’t be waived'); t.refused(seat, { ...action, force: true }, why); };
  t.hard = (seat, action, why) => { const e = t.refused(seat, action, why); assert.deepEqual([e.may, e.hard], [true, true], `can be overridden: ${e.message}`); };
  t.ask = (seat, action, why) => { const e = t.refused(seat, action, why); assert.equal(e.may, true, `can be waived: ${e.message}`); };
  return t;
}

test('people, equipment and ships only go where they could be', () => {
  const t = playing(), space = 'explore-black-cluster-pl';
  const man = t.put('kle-eg-pl', K, `on:${t.kpost}`), gun = t.put('klingon-disruptor-pl', K, `on:${t.kpost}`), ship = t.kship();
  const hand = t.put('kurn-pl', K, `hand:${K}`);
  for (const id of [man, hand]) {
    t.hard(K, t.mv(id, t.at('gault-i2pg', K, 'sp')), /can’t be out in space/);
    t.hard(K, t.mv(id, t.at(space, K, 'sp')), /can’t be out in space/);
    t.hard(K, t.mv(id, t.at(space, K, 'pl')), /no planet there/);
    t.hard(K, t.mv(id, `at:${t.loc('gault-i2pg')}`), /Put people on the planet/);
    t.never(K, t.mv(id, 'line'), /Only missions/);
  }
  t.hard(K, t.mv(hand, `table:${K}`), /not the table/);
  t.hard(K, t.mv(gun, t.at('gault-i2pg', K, 'sp')), /can’t be out in space/);
  t.hard(K, t.mv(ship, `table:${K}`), /not the table/);
  t.hard(K, t.mv(ship, `on:${man}`), /can’t dock/);
  t.ask(K, t.mv(ship, t.at('gault-i2pg', K)), /can’t land/);
  t.hard(K, t.mv(t.put('klingon-outpost-pl', K, `hand:${K}`), t.at('reopen-dig-i2pg', K)), /space facility/);
  t.hard(K, t.mv(man, `on:${gun}`), /can’t be put on/);
  t.never(K, t.mv(t.loc('gault-i2pg'), t.at(space, K, 'sp')), /Move the cards/);
  t.hard(K, t.mv(t.loc('reopen-dig-i2pg'), t.at(space, K, 'sp')), /out in space/);
});

test('dilemmas belong under missions, not on the table or in space', () => {
  const t = playing(), d = t.put('archer-pl', K, `hand:${K}`);
  for (const to of [t.at('gault-i2pg', K, 'sp'), t.at('gault-i2pg', K)]) t.hard(K, t.mv(d, to), /can’t/);
  for (const to of [`table:${K}`, `at:${t.loc('gault-i2pg')}`, `seeds:${t.loc('gault-i2pg')}`]) t.ask(K, t.mv(d, to), /seeded, not played/);
});

test('seeding: whose turn, which pile, which end', () => {
  const t = fresh(), { s } = t;
  assert.equal(s.phase, 'doorway');
  const door = t.id('alternate-universe-door-au', F);
  t.refused(F, { t: 'move', ids: [door], to: `table:${F}` }, /opponent’s turn/);
  t.act(K, { t: 'pass' });
  t.refused(F, { t: 'move', ids: [door], to: `table:${K}` }, /opponent’s side/);
  t.act(F, { t: 'move', ids: [door], to: `table:${F}` });
  while (s.phase === 'doorway') t.act(s.turn, { t: 'pass' });
  const first = s.zones['mis:0'][0];
  t.refused(K, { t: 'move', ids: [s.zones['mis:0'][1]], to: 'line' }, /order they were shuffled/);
  t.refused(K, { t: 'move', ids: [first], to: `table:${K}` }, /spaceline/);
  t.refused(K, { t: 'move', ids: [t.id('archer-pl', K)], to: 'line', force: true }, /Only missions/);
  t.act(K, { t: 'move', ids: [first], to: 'line' });
  t.act(F, { t: 'move', ids: [s.zones['mis:1'][0]], to: 'line' });
  t.refused(K, { t: 'move', ids: [s.zones['mis:0'][0]], to: 'line', index: 1 }, /either end/);
  t.refused(K, { t: 'pass' }, /All missions/);
  while (s.phase === 'mission') t.act(s.turn, { t: 'move', ids: [s.zones[`mis:${s.turn}`][0]], to: 'line', index: 0 });
  assert.equal(s.phase, 'dilemma');

  // Dilemmas and artifacts
  const gault = t.loc('gault-i2pg'), space = t.loc('investigate-shattered-space-pl'), archer = t.id('archer-pl', K);
  const two = s.zones['seed:0'].filter((k) => s.cards[k].c === 'archer-pl');
  const mv = (id, to, more) => ({ t: 'move', ids: [id].flat(), to, ...more });
  for (const to of [`table:${K}`, `at:${gault}`]) assert.equal(t.refused(K, mv(archer, to), /under a mission/).hard, true);
  t.refused(K, mv(archer, `sp:${gault}:0`), /out in space/);
  t.refused(K, mv(archer, `seeds:${space}`), /planet dilemma.*space mission/);
  t.refused(K, mv(t.id('null-space-pl', K), `seeds:${gault}`), /space dilemma.*planet mission/);
  t.refused(K, mv(t.id('horga-hn-pl', K), `seeds:${space}`), /planet missions/);
  t.refused(K, mv(two, `seeds:${gault}`), /one card at a time/);
  t.refused(K, mv(t.id('klingon-outpost-pl', K), `sp:${gault}:0`), /facility phase/);
  t.refused(K, mv(t.id('data-s-head-au', K), `seeds:${gault}`), /Alternate Universe Door/);
  t.act(K, mv(two[0], `seeds:${gault}`));
  t.refused(K, mv(two[1], `seeds:${gault}`), /opponent’s turn/);
  t.act(F, mv(t.id('q-flash-qc', F), `seeds:${gault}`));
  t.refused(K, mv(two[1], `seeds:${gault}`), /only one Archer/);
  t.refused(K, mv(two[0], `seed:${K}`, { force: true }), /stays/);
  t.act(K, mv(t.id('horga-hn-pl', K), `seeds:${gault}`));
  t.act(F, mv(t.id('archer-pl', F), `seeds:${gault}`)); // each player may have one
  t.refused(K, mv(t.id('kurlan-naiskos-pl', K), `seeds:${gault}`), /only one artifact/);
  t.refused(K, { t: 'flip', ids: [s.zones[`seeds:${gault}`][1]] }, /face down/);
  while (s.phase === 'dilemma') t.act(s.turn, { t: 'pass' });

  // Outposts
  const post = t.id('klingon-outpost-pl', K), posts = s.zones['seed:0'].filter((k) => s.cards[k].c === 'klingon-outpost-pl'), at = (c) => `sp:${t.loc(c)}:0`;
  t.refused(K, mv(post, at('homeward-i2pg')), /no Klingon icon/);
  t.refused(K, mv(post, at('cloaked-mission-pl')), /icon|homeworld/);
  t.refused(K, mv(post, `pl:${gault}:0`), /space facility/);
  t.refused(K, mv(post, `table:${K}`), /./);
  t.refused(K, mv(t.id('archer-pl', K, 'seed:'), `seeds:${t.loc('reopen-dig-i2pg')}`), /dilemma phase/);
  t.act(K, mv(post, at('gault-i2pg')));
  assert.equal(t.refused(F, mv(t.id('federation-outpost-pl', F), at('tarchannen-study-qc').replace(':0', ':1')), /no outposts/i).hard, true);
  t.act(F, mv(t.id('federation-outpost-pl', F), at('cargo-rendezvous-i2pg').replace(':0', ':1')));
  t.refused(K, mv(posts.find((k) => k !== post), at('reopen-dig-i2pg')), /only one/);
  t.refused(F, mv(t.id('neutral-outpost-au', F), at('homeward-i2pg').replace(':0', ':1')), /./);
});

test('one card each turn, before orders, and only on your own turn', () => {
  const t = playing(), { s } = t, post = `on:${t.kpost}`;
  const [a, b, kevin] = ['kurn-pl', 'batrell-pl', 'kevin-uxbridge-pl'].map((c) => t.put(c, K, `hand:${K}`)), theirs = t.put('data-pl', F, `hand:${F}`);
  t.ask(F, t.mv(theirs, `on:${t.fpost}`), /isn’t your turn/);
  t.act(K, t.mv(a, post));
  t.ask(K, t.mv(b, post), /only one card each turn/);
  t.act(K, t.mv(kevin, 'stage')); // interrupts don’t count
  t.refused(K, { t: 'endTurn' }, /Finish with Kevin Uxbridge/);
  t.act(K, { t: 'byHand' });
  t.refused(K, { t: 'endTurn' }, /middle of the table/);
  t.act(K, t.mv(kevin, `discard:${K}`));
  assert.equal(s.plays, 1);
  t.act(K, { t: 'endTurn' }); t.act(F, { t: 'endTurn' });
  t.act(K, t.mv(a, t.at('gault-i2pg', K)));
  t.ask(K, t.mv(b, post), /before giving orders/);
  t.ask(K, { t: 'step', step: 'play' }, /before giving orders/);
  t.ask(K, { t: 'draw' }, /one card, at the end/);
  t.ask(K, { t: 'endTurn', draw: false }, /have to draw/);
  t.ask(K, t.mv(b, `discard:${K}`), /discard from your hand/);
  t.never(K, t.mv(theirs, 'stage'), /opponent’s pile/);
  t.ask(K, { t: 'look', pile: 'deck' }, /unless a card/);
  t.ask(K, { t: 'finish' }, /100 points/);
});

test('Red Alert! lets ships, people and equipment report freely', () => {
  const t = playing(), post = `on:${t.kpost}`;
  const alert = t.put('red-alert-pl', K, `hand:${K}`), crew = ['kurn-pl', 'batrell-pl', 'i-k-c-bortas-pl', 'klingon-disruptor-pl'].map((c) => t.put(c, K, `hand:${K}`)), ev = t.put('where-no-one-has-gone-before-pl', K, `hand:${K}`);
  t.act(K, t.mv(alert, `table:${K}`));
  t.ask(K, t.mv(crew[0], post), /only one/); // it was this turn's card
  t.act(K, { t: 'endTurn' }); t.act(F, { t: 'endTurn' });
  for (const id of crew) t.act(K, t.mv(id, post));
  t.ask(K, t.mv(ev, `table:${K}`), /only one/);
});

test('cards report to your own matching outpost, and unique ones only once', () => {
  const t = playing(), { s } = t;
  const k = t.put('kurn-pl', K, `hand:${K}`), ship = t.put('i-k-c-bortas-pl', K, `hand:${K}`), fed = t.put('data-pl', F, `hand:${F}`), farek = t.put('dr-farek-pl', K, `hand:${K}`);
  t.ask(K, t.mv(k, t.at('gault-i2pg', K)), /reports to one of your outposts/);
  t.ask(K, t.mv(k, `on:${t.fpost}`), /opponent’s outpost/);
  t.ask(K, t.mv(ship, t.at('gault-i2pg', K, 'sp')), /docking at one of your outposts/);
  s.cards[t.fpost].o = K; // as if it were ours
  t.ask(K, t.mv(k, `on:${t.fpost}`), /can’t report to a Federation Outpost/);
  t.put('treaty-federation-klingon-pl', K, `table:${K}`);
  t.act(K, t.mv(k, `on:${t.fpost}`)); // a treaty opens it
  s.plays = 0;
  t.act(K, t.mv(farek, `on:${t.kpost}`)); // and Non-Aligned go anywhere
  s.cards[t.fpost].o = F; s.turn = F; s.plays = 0;
  t.act(F, t.mv(fed, `on:${t.fpost}`));
  s.turn = K; s.plays = 0;
  t.put('gowron-pl', K, `on:${t.kpost}`);
  const twin = t.put('gowron-pl', K, `hand:${K}`);
  t.ask(K, t.mv(twin, `on:${t.kpost}`), /only one Gowron/);
});

test('events go where their text says', () => {
  const t = playing(), { s } = t, ship = t.kship(), gault = t.loc('gault-i2pg'), man = t.put('kurn-pl', K, `on:${t.kpost}`);
  const hand = (c) => { s.plays = 0; s.others = 0; return t.put(c, K, `hand:${K}`); };
  const fire = hand('plasma-fire-pl');
  t.ask(K, t.mv(fire, `table:${K}`), /on a ship/i);
  t.ask(K, t.mv(fire, `at:${gault}`), /on a ship/i);
  t.act(K, t.mv(fire, `on:${ship}`));
  const air = hand('atmospheric-ionization-pl');
  t.ask(K, t.mv(air, `at:${t.loc('explore-black-cluster-pl')}`), /played on a planet/);
  t.act(K, t.mv(air, `at:${gault}`));
  t.ask(K, t.mv(hand('where-no-one-has-gone-before-pl'), `on:${ship}`), /on table/i);
  t.ask(K, t.mv(t.id('where-no-one-has-gone-before-pl', K), `table:${F}`), /own side/);
  const dock = hand('spacedock-pl');
  t.ask(K, t.mv(dock, `on:${ship}`), /outpost/i);
  t.act(K, t.mv(dock, `on:${t.kpost}`));
  const advice = hand('mot-s-advice-au');
  s.plays = 0;
  t.act(K, t.mv(advice, `on:${man}`));
  s.turn = F; s.plays = 0;
  t.put('alternate-universe-door-au', F, `hand:${F}`);
  s.turn = K;
  t.ask(F, t.mv(t.id('alternate-universe-door-au', F), 'stage'), /doorway only on your own turn/);
  t.ask(K, t.mv(hand('data-s-head-au'), `on:${t.kpost}`), /Alternate Universe Door/);
});

test('ships need crew, RANGE and a turn of their own', () => {
  const t = playing(), { s } = t, ship = t.kship(), to = (c) => t.at(c, K, 'sp');
  t.ask(K, t.mv(ship, to('reopen-dig-i2pg')), /nobody is aboard/);
  const crew = t.put('kle-eg-pl', K, `on:${ship}`);
  const far = s.zones.line.at(-1), span = t.span(t.loc('gault-i2pg'), far);
  assert.ok(span > 8);
  t.ask(K, t.mv(ship, `sp:${far}:0`), new RegExp(`${span} away, and it has RANGE 8`));
  t.act(K, t.mv(ship, to('reopen-dig-i2pg')));
  assert.equal(s.cards[ship].used, 4);
  assert.equal(s.cards[crew].z, `on:${ship}`);
  s.cards[ship].dmg = true; // RANGE 5 now, 4 of it gone
  t.ask(K, t.mv(ship, to('gault-i2pg')), /RANGE 1 left/);
  t.ask(F, t.mv(ship, to('gault-i2pg')), /opponent’s card/);
  t.ask(K, t.mv(t.kpost, to('reopen-dig-i2pg')), /stays where it was built/);
  t.ask(K, t.mv(crew, t.at('gault-i2pg', K)), /aboard a ship/);
  s.turn = F;
  t.ask(K, t.mv(crew, t.at('reopen-dig-i2pg', K)), /isn’t your turn/);
});

test('Where No One Has Gone Before joins the ends of the spaceline', () => {
  const t = playing(), { s } = t, [first] = s.zones.line, last = s.zones.line.at(-1), ship = t.kship(`sp:${first}:0`);
  t.put('kle-eg-pl', K, `on:${ship}`);
  t.ask(K, t.mv(ship, `sp:${last}:0`), /away/);
  t.put('where-no-one-has-gone-before-pl', K, `table:${K}`);
  t.act(K, t.mv(ship, `sp:${last}:0`));
  assert.ok(s.cards[ship].used <= 8);
});

test('beaming: not when stopped, not through shields, not with enemies', () => {
  const t = playing(), { s } = t, ship = t.kship(), man = t.put('kle-eg-pl', K, `on:${ship}`), gault = t.at('gault-i2pg', K);
  s.cards[man].stop = true;
  t.ask(K, t.mv(man, gault), /is stopped/);
  t.ask(K, { t: 'stop', ids: [man], on: false }, /next turn starts/);
  delete s.cards[man].stop;
  const theirs = t.put('runabout-pl', F, t.at('gault-i2pg', F, 'sp'));
  t.ask(K, t.mv(man, `on:${theirs}`), /opponent’s shields/);
  s.cards[ship].stop = true;
  t.ask(K, t.mv(man, gault), /is stopped/);
  delete s.cards[ship].stop;
  s.cards[theirs].o = K;
  t.ask(K, t.mv(man, `on:${theirs}`), /without a treaty/);
  s.cards[theirs].o = F;
  t.act(K, t.mv(man, gault));
  s.turn = F;
  const holo = t.put('dr-leah-brahms-pl', F, `on:${theirs}`);
  t.ask(F, t.mv(holo, t.at('gault-i2pg', F)), /Holo-Projectors/);
});

test('cards in play aren’t thrown away without a reason', () => {
  const t = playing(), { s } = t, man = t.put('kle-eg-pl', K, `on:${t.kpost}`), kevin = t.put('kevin-uxbridge-pl', F, `hand:${F}`);
  t.ask(K, t.mv(man, `discard:${K}`), /Nothing has discarded Kle/);
  t.ask(K, t.mv(man, `hand:${K}`), /back to hand/);
  t.never(K, t.mv(man, `seed:${K}`), /Seeding is over/);
  t.ask(F, t.mv(man, `discard:${K}`), /./);
  t.act(F, t.mv(kevin, 'stage')); // now a card is taking effect
  t.act(F, t.mv(man, `discard:${K}`));
  assert.equal(s.cards[man].z, `discard:${K}`);
});

test('who can attempt a mission', () => {
  const t = playing(), { s } = t, go = (grp) => ({ t: 'attempt', grp });
  const ship = t.kship(), man = t.put('kle-eg-pl', K, `on:${ship}`), gault = t.at('gault-i2pg', K), space = 'explore-black-cluster-pl';
  t.hard(K, go(`on:${ship}`), /planet mission/);
  t.never(K, go(`on:${t.kpost}`), /not an outpost/);
  t.never(K, go(gault), /nobody there/i);
  t.act(K, t.mv(man, gault));
  s.cards[man].stop = true;
  t.never(K, go(gault), /Stopped/);
  delete s.cards[man].stop;
  s.turn = F; t.ask(K, go(gault), /isn’t your turn/); s.turn = K;
  const other = t.put('kromm-pl', K, t.at('homeward-i2pg', K));
  assert.ok(other);
  t.ask(K, go(t.at('homeward-i2pg', K)), /needs someone Federation/);
  s.cards[t.loc('gault-i2pg')].solved = F;
  t.never(K, go(gault), /already been solved/);
  // At a space mission it's the crew, and not in dock.
  const two = t.put('i-k-c-bortas-pl', K, t.at(space, K, 'sp'));
  t.put('dr-farek-pl', K, `on:${two}`);
  t.ask(K, go(`on:${two}`), /Nobody aboard matches/);
  t.put('batrell-pl', K, `on:${two}`);
  s.cards[two].stop = true; t.ask(K, go(`on:${two}`), /is stopped/); delete s.cards[two].stop;
  t.act(K, go(`on:${two}`));
});

test('an attempt goes card by card until it’s done', () => {
  const t = playing(), { s } = t, grp = t.at('gault-i2pg', K), m = t.loc('gault-i2pg');
  const a = t.put('kle-eg-pl', K, grp), b = t.put('batrell-pl', K, grp);
  const art = t.put('tox-uthat-pl', F, `seeds:${m}`), good = t.put('archer-pl', F, `seeds:${m}`), bad = t.put('null-space-pl', K, `seeds:${m}`);
  t.act(K, { t: 'attempt', grp });
  t.hard(K, { t: 'solve' }, /still cards to face/);
  t.ask(K, { t: 'endAttempt' }, /can’t be given up/);
  t.ask(K, t.mv(a, `on:${t.kpost}`), /mission attempt first/);
  t.refused(F, { t: 'reveal' }, /opponent/);
  t.act(K, { t: 'reveal' });
  assert.equal(s.attempt.cur, bad);
  assert.match(s.log.at(-1).text, /space dilemma/, 'a mis-seed is pointed out');
  t.ask(K, { t: 'resolve', how: 'done' }, /mis-seeded/);
  t.act(K, { t: 'resolve', how: 'out' });
  assert.equal(s.cards[bad].z, `out:${K}`);
  t.act(K, { t: 'reveal' });
  assert.equal(s.attempt.cur, good);
  t.ask(K, { t: 'resolve', how: 'out' }, /seeded properly/);
  t.act(K, t.mv(a, `discard:${K}`)); // killed by it
  t.act(K, { t: 'resolve', how: 'done' });
  t.act(K, { t: 'reveal' });
  assert.equal(s.attempt.cur, null);
  const no = t.refused(K, { t: 'solve' }, /can’t solve this mission/); // Kay's own mis-seed was here
  assert.match(no.message, /requirements/);
  t.ask(K, { t: 'solve', points: 99 }, /worth 30/);
  t.act(K, { t: 'solve', force: true });
  assert.equal(s.score[K], 30);
  // The artifact is Kay's now, goes into Kay's hand, and back to Fern when it's used up.
  assert.equal(s.cards[art].o, K);
  t.act(K, t.mv(art, `hand:${K}`));
  t.act(K, t.mv(art, 'stage'));
  t.act(K, t.mv(art, `discard:${K}`));
  assert.equal(s.cards[art].z, `discard:${F}`);
  assert.ok(b);
});

test('ship battles: who can start one, return fire, damage and repairs', () => {
  const t = playing(), { s } = t, here = 'homeward-i2pg', ship = t.kship(t.at(here, K, 'sp')), foe = t.put('runabout-pl', F, t.at(here, F, 'sp'));
  const fight = (ids = [ship], target = foe) => ({ t: 'battle', kind: 'ship', ids, target });
  t.ask(K, fight(), /nobody aboard who can fire/);
  t.put('kle-eg-pl', K, `on:${ship}`);
  t.ask(K, fight(), /needs a leader/);
  t.put('batrell-pl', K, `on:${ship}`);
  const away = t.kship(t.at('gault-i2pg', K, 'sp'));
  t.never(K, fight([away]), /same location/);
  s.cards[ship].stop = true; t.ask(K, fight(), /is stopped/); delete s.cards[ship].stop;
  t.act(K, fight());
  assert.equal(s.battle.back, null, 'an empty ship can’t return fire');
  t.ask(K, { t: 'battleEnd', apply: false }, /called off/);
  t.act(K, { t: 'battleEnd' });
  assert.equal(s.cards[foe].dmg, true);
  t.ask(K, t.mv(ship, t.at('gault-i2pg', K, 'sp')), /stopped/);
  t.act(K, { t: 'endTurn' });
  // The Federation can't attack, but it can hit back where it was attacked.
  t.put('jean-luc-picard-pl', F, `on:${foe}`);
  const spare = t.put('u-s-s-nebula-pl', F, t.at('gault-i2pg', F, 'sp')); t.put('data-pl', F, `on:${spare}`);
  t.ask(F, fight([spare], away), /Federation can’t start a battle/);
  t.act(F, fight([foe], ship));
  t.act(K, { t: 'fireBack', target: foe });
  t.act(F, { t: 'battleEnd' });
  assert.equal(s.cards[foe].z, `discard:${F}`, 'a second hit destroys it');
  t.act(F, { t: 'endTurn' });
  // Two full turns in dock mend a ship.
  s.cards[away].dmg = true; t.put('kromm-pl', K, `on:${away}`);
  t.ask(K, { t: 'damage', ids: [away] }, /two full turns/);
  t.act(K, t.mv(away, `on:${t.kpost}`));
  const turn = () => { t.act(K, { t: 'endTurn' }); t.act(F, { t: 'endTurn' }); };
  turn(); assert.ok(s.cards[away].dmg, 'docking part way through a turn doesn’t count');
  turn(); assert.ok(s.cards[away].dmg);
  turn(); assert.equal(s.cards[away].dmg, undefined);
  t.ask(K, { t: 'battle', kind: 'ship', ids: [away], target: spare }, /docked/);
});

test('personnel battles', () => {
  const t = playing(), { s } = t, a = t.at('gault-i2pg', K), b = t.at('gault-i2pg', F), fight = (x = a, y = b) => ({ t: 'battle', kind: 'away', a: x, b: y });
  t.never(K, fight(), /Both sides need personnel/);
  t.put('kle-eg-pl', K, a); const dead = t.put('hannah-bates-pl', F, b), dr = t.put('mendon-pl', F, b);
  t.ask(K, fight(), /needs a leader/);
  const boss = t.put('kurn-pl', K, a);
  t.put('calloway-pl', F, t.at('homeward-i2pg', F));
  t.never(K, fight(a, t.at('homeward-i2pg', F)), /same place/);
  s.turn = F; t.ask(F, fight(b, a), /leader|Federation/); s.turn = K;
  t.act(K, fight());
  assert.equal(s.battle.rows.length, 2);
  t.act(K, { t: 'battleEnd' });
  assert.ok([dead, dr].some((id) => s.cards[id].z === `discard:${F}`));
  assert.equal(s.cards[boss].stop, true);
});

test('the game ends at 100 points, or when both decks are empty', () => {
  let t = playing();
  t.act(K, { t: 'score', by: 99 });
  assert.equal(t.s.phase, 'play');
  t.act(K, { t: 'score', by: 1 });
  assert.deepEqual([t.s.phase, t.s.winner], ['over', K]);
  t = playing();
  const { s } = t;
  for (const seat of [K, F]) for (const id of s.zones[`deck:${seat}`].splice(1)) { (s.zones[`discard:${seat}`] ||= []).push(id); s.cards[id].z = `discard:${seat}`; }
  s.score = [10, 25];
  t.act(K, { t: 'endTurn' });
  assert.equal(s.phase, 'play');
  t.act(F, { t: 'endTurn' });
  assert.deepEqual([s.phase, s.winner], ['over', F]);
});

test('a refusal never says what a hidden card is', () => {
  const t = playing(), secret = t.put('null-space-pl', K, `seeds:${t.loc('homeward-i2pg')}`);
  for (const to of [`sp:${t.loc('homeward-i2pg')}:1`, `discard:${K}`, `table:${F}`, 'stage', `at:${t.loc('homeward-i2pg')}`]) {
    const e = t.refused(F, t.mv(secret, to), /don’t know what that card is/);
    assert.doesNotMatch(e.message, /Null|dilemma/i);
  }
  // The browser works out the same answer from what it's been sent.
  const man = t.put('kle-eg-pl', K, `on:${t.kpost}`), to = t.at('gault-i2pg', K, 'sp');
  assert.deepEqual(judge(view(t.s, K), K, [man], to, catalog), judge(t.s, K, [man], to, catalog));
});

test('basic rules can be overridden, and both players are told', () => {
  const t = playing(), { s } = t, space = 'explore-black-cluster-pl', gault = t.loc('gault-i2pg');
  const over = (id, to, seat = K) => { t.hard(seat, t.mv(id, to), /./); t.act(seat, t.mv(id, to, { force: true })); assert.equal(s.cards[id].z, to); for (const x of [K, F]) assert.match(view(s, x).log.findLast((l) => l.warn).warn[0], /^Overrode a rule/); };
  const man = t.put('kle-eg-pl', K, `on:${t.kpost}`), gun = t.put('klingon-disruptor-pl', K, `on:${t.kpost}`), ship = t.kship();
  over(man, t.at('gault-i2pg', K, 'sp'));
  t.act(K, t.mv(man, `on:${t.kpost}`)); // and back again, as usual
  over(gun, t.at('gault-i2pg', K, 'sp'));
  over(ship, `on:${man}`);
  over(ship, `table:${K}`);
  over(t.put('kurn-pl', K, `hand:${K}`), t.at(space, K));
  over(t.loc('reopen-dig-i2pg'), `seeds:${gault}`);
  t.refused(K, t.mv(gault, `at:${gault}`, { force: true }), /on itself/);
  t.refused(K, t.mv(gun, 'line', { force: true }), /Only missions/);
  // An interrupt, put on a person.
  over(t.put('kevin-uxbridge-pl', K, `hand:${K}`), `on:${man}`);
});

test('overriding the order of seeding keeps the game going, and isn’t a secret', () => {
  const t = fresh(), { s } = t, mv = (ids, to) => ({ t: 'move', ids: [ids].flat(), to, force: true });
  while (s.phase === 'doorway') t.act(s.turn, { t: 'pass' });
  t.act(K, mv(s.zones['mis:0'][1], 'line'));
  t.act(K, mv(s.zones['mis:0'][0], 'line')); // out of turn
  assert.match(s.log.at(-1).warn[0], /Overrode a rule.*opponent’s turn/);
  t.act(F, mv([...s.zones['mis:1']], 'line'));
  while (s.phase === 'mission') t.act(s.turn, { t: 'move', ids: [s.zones[`mis:${s.turn}`][0]], to: 'line', index: 0 });
  assert.equal(s.phase, 'dilemma');
  const gault = t.loc('gault-i2pg'), two = s.zones['seed:0'].filter((k) => s.cards[k].c === 'archer-pl');
  t.act(K, mv(two, `seeds:${gault}`));
  assert.deepEqual(view(s, F).log.at(-1).warn, ['Overrode a rule.'], 'told, but not what the cards are');
  assert.doesNotMatch(JSON.stringify(view(s, F).log.at(-1)), /Archer/);
  while (s.phase !== 'play') t.act(s.turn, { t: 'pass' });
});
