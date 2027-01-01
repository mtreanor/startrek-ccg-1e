// A real game, move for move: the one Decipher published with the Introductory
// Two-Player Game in 1997. Kay plays the Klingons and wins 115 to 65. Every move has
// to be accepted as it stands, and the score has to come out the same each turn.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deckOf, table } from './table.mjs';

const K = 0, F = 1;
// West to east: the mission, who placed it, and the dilemma under it.
const LINE = [
  ['sensitive-search-wp', K, 'the-gatherers-i2pg'], ['hostage-situation-i2pg', F, 'malfunctioning-door-i2pg'], ['distress-mission-i2pg', F, 'male-s-love-interest-pl'],
  ['avert-danger-i2pg', K, 'impassable-door-pl'], ['reported-activity-i2pg', K, 'anaphasic-organism-pl'], ['cargo-rendezvous-i2pg', F, 'female-s-love-interest-pl'],
  ['survey-instability-i2pg', F, 'hidden-entrance-i2pg'], ['gault-i2pg', K, 'archer-pl'], ['homeward-i2pg', F, 'microvirus-pl'],
  ['a-good-place-to-die-i2pg', K, 'ferengi-attack-i2pg'], ['reopen-dig-i2pg', K, 'hunter-gangs-i2pg'], ['gravesworld-i2pg', F, 'alien-labyrinth-i2pg'],
];
// Each draw deck from the top: seven for the first hand, then one a turn. The
// account doesn't say what was left at the end, so the last two are made up.
const DRAWS = {
  [K]: ['dukath-pl', 'dr-farek-pl', 'b-ijik-pl', 'torin-pl', 'j-ddan-pl', 'countermanda-au', 'yellow-alert-au',
    'vekor-pl', 'kle-eg-pl', 'divok-pl', 'vekma-pl', 'i-k-c-k-vort-pl', 'kromm-pl', 'wormhole-pl', 'torin-pl', 'batrell-pl', 'wormhole-pl', 'where-no-one-has-gone-before-pl', 'klag-pl', 'divok-pl', 'divok-pl'],
  [F]: ['spock-i2pg', 'taitt-pl', 'christopher-hobson-pl', 'wormhole-pl', 'particle-fountain-pl', 'vekor-pl', 'long-range-scan-pl',
    'runabout-pl', 'mendon-i2pg', 'taurik-pl', 'spacedock-pl', 'montgomery-scott-au', 'wormhole-pl', 'darian-wallace-pl', 'linda-larson-pl', 'gorta-pl', 'calloway-pl', 'simon-tarses-pl', 'u-s-s-nebula-pl', 'simon-tarses-pl', 'simon-tarses-pl'],
};
const MISSIONS = {
  [K]: ['reported-activity-i2pg', 'avert-danger-i2pg', 'gault-i2pg', 'a-good-place-to-die-i2pg', 'reopen-dig-i2pg', 'sensitive-search-wp'],
  [F]: ['cargo-rendezvous-i2pg', 'survey-instability-i2pg', 'homeward-i2pg', 'distress-mission-i2pg', 'hostage-situation-i2pg', 'gravesworld-i2pg'],
};
const seeder = ([mission, owner]) => (mission === 'cargo-rendezvous-i2pg' ? K : 1 - owner);

test('the published two-player game plays through to the same result', () => {
  const t = table([K, F].map((seat) => deckOf(seat ? 'Federation' : 'Klingon', [
    ...MISSIONS[seat], ...DRAWS[seat], seat ? 'federation-outpost-pl' : 'klingon-outpost-pl', ...LINE.filter((l) => seeder(l) === seat).map((l) => l[2]),
  ])));
  const { s } = t;
  const stack = (zone, ids) => { const pool = [...s.zones[zone]]; s.zones[zone] = ids.map((c) => pool.splice(pool.findIndex((k) => s.cards[k].c === c), 1)[0]); };
  for (const seat of [K, F]) { stack(`mis:${seat}`, MISSIONS[seat]); stack(`deck:${seat}`, DRAWS[seat]); }

  // ---- Seeding ----
  assert.equal(s.phase, 'mission');
  const order = LINE.map((l) => l[0]), placed = [];
  for (let i = 0; i < 12; i++) {
    const seat = i % 2, c = MISSIONS[seat][i >> 1];
    assert.equal(s.turn, seat);
    // Whichever end keeps the finished spaceline in order.
    const left = placed.length && order.indexOf(c) < Math.min(...placed.map((x) => order.indexOf(x)));
    t.act(seat, { t: 'move', ids: [t.id(c, seat, 'mis')], to: 'line', index: left ? 0 : -1 });
    placed.push(c);
  }
  assert.deepEqual(s.zones.line.map((k) => s.cards[k].c), order);
  assert.equal(s.phase, 'dilemma');
  while (s.phase === 'dilemma') {
    const seat = s.turn, next = LINE.find((l) => seeder(l) === seat && s.zones[`seed:${seat}`].some((k) => s.cards[k].c === l[2]));
    if (next) t.move(seat, next[2], `seeds:${t.loc(next[0])}`); else t.act(seat, { t: 'pass' });
  }
  const at = (c, seat, kind = 'pl') => `${kind}:${t.loc(c)}:${seat}`;
  t.move(K, 'klingon-outpost-pl', at('gault-i2pg', K, 'sp'));
  t.move(F, 'federation-outpost-pl', at('cargo-rendezvous-i2pg', F, 'sp'));
  assert.equal(s.phase, 'play');

  // ---- Moves ----
  const base = [`on:${t.id('klingon-outpost-pl')}`, `on:${t.id('federation-outpost-pl')}`];
  const ship = (seat) => `on:${t.id(seat ? 'runabout-pl' : 'i-k-c-k-vort-pl', seat)}`, shipName = ['i-k-c-k-vort-pl', 'runabout-pl'];
  const report = (seat, c) => t.move(seat, c, base[seat], 'hand');
  const beam = (seat, cards, to) => t.move(seat, cards, to);
  const fly = (seat, c, used) => { t.move(seat, shipName[seat], at(c, seat, 'sp')); if (used !== undefined) assert.equal(s.cards[t.id(shipName[seat], seat)].used, used, `RANGE used to ${c}`); };
  const dock = (seat, used) => { t.move(seat, shipName[seat], base[seat]); if (used !== undefined) assert.equal(s.cards[t.id(shipName[seat], seat)].used, used); };
  const face = (seat, grp, dilemma) => { t.act(seat, { t: 'attempt', grp }); t.act(seat, { t: 'reveal' }); assert.equal(s.cards[s.attempt.cur].c, dilemma); };
  const kill = (seat, c, grp) => t.act(seat, { t: 'move', ids: [s.zones[grp].find((k) => s.cards[k].c === c)], to: `discard:${seat}` });
  const resolve = (seat, how, more) => t.act(seat, { t: 'resolve', how, ...more });
  const solve = (seat, total) => { t.act(seat, { t: 'solve' }); assert.equal(s.score[seat], total); };
  const end = (seat, drew) => { t.act(seat, { t: 'endTurn' }); assert.equal(s.cards[s.zones[`hand:${seat}`].at(-1)].c, drew); assert.equal(s.turn, 1 - seat); };
  const wormholes = (seat) => { for (let i = 0; i < 2; i++) t.move(seat, 'wormhole-pl', 'stage', 'hand'); };
  const clear = (seat) => t.act(seat, { t: 'move', ids: [...s.zones.stage], to: `discard:${seat}` });

  // Turn 1
  report(K, 'torin-pl');
  beam(K, 'torin-pl', at('gault-i2pg', K));
  face(K, at('gault-i2pg', K), 'archer-pl');
  kill(K, 'torin-pl', at('gault-i2pg', K));
  resolve(K, 'done');
  t.refused(K, { t: 'reveal' }, /no more cards|nobody left/);
  t.act(K, { t: 'endAttempt' });
  end(K, 'vekor-pl');
  report(F, 'spock-i2pg'); end(F, 'runabout-pl');
  // Turns 2 to 4
  report(K, 'j-ddan-pl'); end(K, 'kle-eg-pl');
  report(F, 'taitt-pl'); end(F, 'mendon-i2pg');
  report(K, 'b-ijik-pl'); end(K, 'divok-pl');
  report(F, 'christopher-hobson-pl'); end(F, 'taurik-pl');
  report(K, 'kle-eg-pl'); end(K, 'vekma-pl');
  report(F, 'taurik-pl'); end(F, 'spacedock-pl');
  // Turn 5: the Klingons solve Gault
  report(K, 'vekma-pl');
  beam(K, ['vekma-pl', 'kle-eg-pl', 'b-ijik-pl', 'j-ddan-pl'], at('gault-i2pg', K));
  t.act(K, { t: 'attempt', grp: at('gault-i2pg', K) });
  solve(K, 30);
  end(K, 'i-k-c-k-vort-pl');
  report(F, 'vekor-pl'); end(F, 'montgomery-scott-au');
  // Turns 6 and 7
  report(K, 'dr-farek-pl'); end(K, 'kromm-pl');
  report(F, 'montgomery-scott-au'); end(F, 'wormhole-pl');
  report(K, 'i-k-c-k-vort-pl'); end(K, 'wormhole-pl');
  report(F, 'runabout-pl'); end(F, 'darian-wallace-pl');
  // Turn 8: a Klingon raid on Cargo Rendezvous falls short
  t.move(K, 'yellow-alert-au', `table:${K}`, 'hand');
  const raid = ['dr-farek-pl', 'vekma-pl', 'j-ddan-pl', 'kle-eg-pl', 'b-ijik-pl'];
  beam(K, raid, ship(K));
  fly(K, 'cargo-rendezvous-i2pg', 6);
  beam(K, raid, at('cargo-rendezvous-i2pg', K));
  face(K, at('cargo-rendezvous-i2pg', K), 'female-s-love-interest-pl');
  t.move(K, 'vekma-pl', at('gravesworld-i2pg', K));
  resolve(K, 'done');
  t.refused(K, { t: 'solve' }, /don’t meet the requirements/);
  t.act(K, { t: 'endAttempt', stop: false });
  beam(K, raid.filter((c) => c !== 'vekma-pl'), ship(K));
  end(K, 'torin-pl');
  report(F, 'mendon-i2pg');
  const seven = ['mendon-i2pg', 'taitt-pl', 'spock-i2pg', 'montgomery-scott-au', 'taurik-pl', 'vekor-pl', 'christopher-hobson-pl'];
  beam(F, seven, at('cargo-rendezvous-i2pg', F));
  t.act(F, { t: 'attempt', grp: at('cargo-rendezvous-i2pg', F) });
  solve(F, 35);
  t.move(F, 'particle-fountain-pl', 'stage', 'hand');
  t.act(F, { t: 'score', by: 5, why: 'Particle Fountain' });
  clear(F);
  assert.equal(s.score[F], 40);
  beam(F, seven, ship(F));
  fly(F, 'survey-instability-i2pg', 3);
  beam(F, seven, at('survey-instability-i2pg', F));
  face(F, at('survey-instability-i2pg', F), 'hidden-entrance-i2pg');
  resolve(F, 'done');
  solve(F, 65);
  beam(F, seven, ship(F));
  dock(F, 6);
  end(F, 'linda-larson-pl');
  // Turn 9
  report(K, 'kromm-pl');
  dock(K, 5);
  beam(K, 'kromm-pl', ship(K));
  fly(K, 'homeward-i2pg', 8);
  end(K, 'batrell-pl');
  report(F, 'darian-wallace-pl');
  beam(F, 'darian-wallace-pl', ship(F));
  t.refused(F, { t: 'move', ids: [t.id('runabout-pl', F)], to: at('homeward-i2pg', F, 'sp') }, /8 away/);
  wormholes(F); fly(F, 'homeward-i2pg'); clear(F);
  assert.equal(s.cards[t.id('runabout-pl', F)].used || 0, 0, 'a wormhole uses no RANGE');
  beam(F, ['spock-i2pg', 'darian-wallace-pl'], at('homeward-i2pg', F));
  face(F, at('homeward-i2pg', F), 'microvirus-pl');
  kill(F, 'darian-wallace-pl', at('homeward-i2pg', F));
  resolve(F, 'stop');
  assert.equal(s.cards[t.id('spock-i2pg', F)].stop, true);
  end(F, 'gorta-pl');
  // Turn 10: the K'Vort attacks the Runabout
  report(K, 'batrell-pl');
  dock(K, 2);
  beam(K, 'batrell-pl', ship(K));
  fly(K, 'homeward-i2pg', 5);
  const kvort = t.id('i-k-c-k-vort-pl', K), runabout = t.id('runabout-pl', F);
  t.act(K, { t: 'battle', kind: 'ship', ids: [kvort], target: runabout });
  assert.deepEqual([s.battle.weapons, s.battle.shields, s.battle.result], [6, 5, 'hit']);
  t.refused(K, { t: 'battleEnd' }, /decides first/);
  t.act(F, { t: 'fireBack', target: kvort });
  assert.deepEqual([s.battle.back.weapons, s.battle.back.shields, s.battle.back.result], [5, 6, 'miss']);
  t.act(K, { t: 'battleEnd' });
  assert.deepEqual([s.cards[runabout].dmg, s.cards[kvort].dmg], [true, undefined]);
  t.refused(K, { t: 'move', ids: [kvort], to: base[K] }, /stopped/);
  end(K, 'wormhole-pl');
  report(F, 'linda-larson-pl');
  beam(F, 'spock-i2pg', ship(F));
  fly(F, 'survey-instability-i2pg', 5); // all a damaged ship has
  end(F, 'calloway-pl');
  // Turn 11
  report(K, 'dukath-pl');
  dock(K, 2);
  beam(K, 'dukath-pl', ship(K));
  fly(K, 'a-good-place-to-die-i2pg', 8);
  const crew = (seat) => s.zones[ship(seat)].map((k) => s.cards[k].c);
  let all = crew(K);
  beam(K, all, at('a-good-place-to-die-i2pg', K));
  face(K, at('a-good-place-to-die-i2pg', K), 'ferengi-attack-i2pg');
  resolve(K, 'done');
  solve(K, 55);
  end(K, 'where-no-one-has-gone-before-pl');
  report(F, 'calloway-pl');
  dock(F, 3);
  end(F, 'simon-tarses-pl');
  // Turn 12
  t.move(K, 'where-no-one-has-gone-before-pl', `table:${K}`, 'hand');
  beam(K, all, ship(K));
  fly(K, 'reopen-dig-i2pg', 4);
  beam(K, all, at('reopen-dig-i2pg', K));
  face(K, at('reopen-dig-i2pg', K), 'hunter-gangs-i2pg');
  kill(K, 'kromm-pl', at('reopen-dig-i2pg', K));
  resolve(K, 'done');
  solve(K, 80);
  end(K, 'klag-pl');
  t.move(F, 'spacedock-pl', base[F], 'hand');
  assert.equal(s.cards[runabout].dmg, undefined, 'Spacedock repairs the docked Runabout');
  beam(F, ['linda-larson-pl', 'calloway-pl'], ship(F));
  fly(F, 'reported-activity-i2pg', 3);
  beam(F, crew(F), at('reported-activity-i2pg', F));
  face(F, at('reported-activity-i2pg', F), 'anaphasic-organism-pl');
  kill(F, 'taitt-pl', at('reported-activity-i2pg', F));
  resolve(F, 'stop');
  end(F, 'u-s-s-nebula-pl');
  // Turn 13: the Klingons win
  report(K, 'klag-pl');
  all = s.zones[at('reopen-dig-i2pg', K)].map((k) => s.cards[k].c);
  beam(K, all, ship(K));
  fly(K, 'gravesworld-i2pg', 5);
  beam(K, 'vekma-pl', ship(K));
  wormholes(K); fly(K, 'distress-mission-i2pg'); clear(K);
  beam(K, crew(K), at('distress-mission-i2pg', K));
  face(K, at('distress-mission-i2pg', K), 'male-s-love-interest-pl');
  t.move(K, 'dr-farek-pl', at('gravesworld-i2pg', K));
  resolve(K, 'done');
  solve(K, 115);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, K);
  assert.deepEqual(s.score, [115, 65]);
  assert.ok(!s.log.some((l) => l.warn), 'no move needed a rule waived');
});
