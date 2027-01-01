// Runs what every card says, on a busy table, with random answers: nothing may break,
// name a card that isn't there, or leave a card in two places.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { begin } from '../play/shared/carryout.js';
import { CARDS } from '../play/shared/cards/index.js';
import { view } from '../play/shared/engine.js';
import { evaluate, opWords, targets } from '../play/shared/guide.js';
import { fxWords, live } from '../play/shared/live.js';
import { catalog, deckOf, seededRandom, sound, table } from './table.mjs';

// More goes at each card: CARD_SEEDS=20 npm test
const SEEDS = Number(process.env.CARD_SEEDS) || 3;
const cards = [...catalog.values()].filter((c) => /-(pl|au|qc)$/.test(c.id));
const byName = (name) => cards.find((c) => c.name === name) || [...catalog.values()].find((c) => c.name === name);
const MISS = [['gault-i2pg', 'reopen-dig-i2pg', 'avert-danger-i2pg', 'explore-black-cluster-pl', 'cloaked-mission-pl', 'investigate-legend-au'].filter((c) => catalog.has(c)), ['homeward-i2pg', 'cargo-rendezvous-i2pg', 'survey-instability-i2pg', 'investigate-shattered-space-pl', 'excavation-pl', 'tarchannen-study-qc']];
const SIDE = [
  { post: 'klingon-outpost-pl', ships: ['i-k-c-k-vort-pl', 'i-k-c-bortas-pl'], crew: ['gowron-pl', 'kurn-pl', 'batrell-pl', 'kle-eg-pl', 'b-ijik-pl', 'dr-farek-pl', 'torin-pl', 'kromm-pl'], gear: 'klingon-disruptor-pl' },
  { post: 'federation-outpost-pl', ships: ['u-s-s-enterprise-pl', 'u-s-s-nebula-pl'], crew: ['jean-luc-picard-pl', 'data-pl', 'taitt-pl', 'mendon-pl', 'hannah-bates-pl', 'leah-brahms-pl', 'taurik-pl', 'calloway-pl', 'simon-tarses-pl'], gear: 'tox-uthat-pl' },
];
const EXTRA = ['spacedock-pl', 'red-alert-pl', 'plasma-fire-pl', 'horga-hn-pl', 'archer-pl', 'anaphasic-organism-pl', 'kevin-uxbridge-pl', 'wormhole-pl'];

// Two sides in space, aboard ships, on planets and at outposts, with one extra card.
function busy(c, seed) {
  const random = seededRandom(seed), q = cards.filter((x) => x.type === 'Q card').slice(0, 6).map((x) => x.id);
  const t = table([0, 1].map((k) => deckOf(String(k), [...MISS[k], SIDE[k].post, ...SIDE[k].ships, ...SIDE[k].crew, SIDE[k].gear, ...EXTRA, ...EXTRA, c.id, ...q, ...Array(12).fill('simon-tarses-pl')])), { random }), { s } = t;
  for (const k of [0, 1]) {
    for (const z of ['seed', 'mis', 'hand']) { s.zones[`deck:${k}`].push(...(s.zones[`${z}:${k}`] || []).splice(0)); } for (const id of s.zones[`deck:${k}`]) s.cards[id].z = `deck:${k}`;
  }
  for (const k of [0, 1]) for (const m of MISS[k]) t.put(m, k, 'line');
  Object.assign(s, { phase: 'play', round: 3, turn: 0, first: 0, score: [40, 25] });
  const at = (m, k, kind) => `${kind}:${t.loc(m)}:${k}`, here = MISS[0][0];
  for (const k of [0, 1]) {
    const post = t.put(SIDE[k].post, k, at(MISS[k][0], k, 'sp')), ship = t.put(SIDE[k].ships[0], k, at(here, k, 'sp'));
    t.put(SIDE[k].ships[1], k, `on:${post}`);
    SIDE[k].crew.forEach((x, i) => t.put(x, k, i < 4 ? `on:${ship}` : i < 7 ? at(here, k, 'pl') : `on:${post}`));
    t.put(SIDE[k].gear, k, `on:${ship}`); t.put('spacedock-pl', k, `on:${post}`); t.put('red-alert-pl', k, `table:${k}`); t.put('plasma-fire-pl', 1 - k, `on:${ship}`);
    for (const x of ['archer-pl', 'anaphasic-organism-pl']) t.put(x, k, `seeds:${t.loc(here)}`);
    for (const x of ['kevin-uxbridge-pl', 'wormhole-pl']) { t.put(x, k, `hand:${k}`); t.put(x, k, `discard:${k}`); }
  }
  return { ...t, here, at };
}

function answerFor(q, random) {
  const n = (k) => Math.floor(random() * k), mix = (l) => [...l].sort(() => random() - 0.5);
  if (q.type === 'pick') return mix(q.from).slice(0, q.upTo ? 1 + n(q.n) : q.n);
  if (q.type === 'ask') return q.options[n(q.options.length)][0];
  if (q.type === 'choose') return mix(q.options).slice(0, q.n);
  return q.type === 'num' ? q.min + n(q.max - q.min + 1) : undefined;
}

// Answers everything that's asked and agrees to everything, until nothing's left.
function settle(t, random, say) {
  const { s } = t;
  for (let i = 0; s.guide && s.phase === 'play'; i++) {
    assert.ok(i < 120, `${say}: never ends (${catalog.get(s.cards[s.guide.id].c).name} ${s.guide.kind})`);
    const g = s.guide;
    evaluate(s, catalog, { ...s.guides.at(-1), answers: [...s.guides.at(-1).answers], strict: true });
    for (const o of g.ops) {
      for (const id of [...(o.ids || []), ...(o.id ? [o.id] : [])]) assert.ok(s.cards[id], `${say}: no card ${id} in ${o.op}`);
      const words = opWords(o, (id) => s.cards[id]?.c || assert.fail(`${say}: ${o.op} names ${id}`), ['Kay', 'Fern'], { where: String });
      assert.ok(!/undefined|NaN|\[object/.test(words), `${say}: “${words}”`);
    }
    for (const k of [0, 1]) view(s, k);
    if (g.q) t.act(g.q.who, { t: 'answer', v: answerFor(g.q, random) }); else t.act(g.seat, { t: 'doIt' });
  }
  for (const [id, x] of Object.entries(s.cards)) { const c = live(s, catalog, id); for (const f of x.fx || []) assert.ok(!/undefined|NaN/.test(fxWords(f, ['Kay', 'Fern'])), `${say}: ${fxWords(f, ['Kay', 'Fern'])}`); assert.ok(!Number.isNaN(c?.strength), say); }
  assert.ok(s.score.every(Number.isFinite), `${say}: score ${s.score}`);
  sound(s);
}

test('every card with something to do is known to the game', () => {
  const plain = new Set(['Cryosatellite', 'Federation Outpost', 'Klingon Outpost', 'Neutral Outpost', 'Romulan Outpost', 'Terraforming Station']);
  const missing = cards.filter((c) => ['Dilemma', 'Event', 'Interrupt', 'Artifact', 'Equipment', 'Doorway', 'Q card'].includes(c.type) && !Object.hasOwn(CARDS, c.name) && !plain.has(c.name)).map((c) => c.name);
  assert.deepEqual(missing, []);
  for (const name of Object.keys(CARDS)) assert.ok(byName(name), `${name} isn’t a card`);
});

for (const [type, kind] of [['Dilemma', 'face'], ['Q card', 'face'], ['Event', 'play'], ['Interrupt', 'play'], ['Artifact', 'play'], ['Doorway', 'play'], ['Equipment', 'play'], ['', 'other']]) {
  test(`${type || 'people, ships and places'}: every one works through`, () => {
    const broken = [];
    for (const name of Object.keys(CARDS)) {
      const c = byName(name), spec = CARDS[name];
      if (type ? c.type !== type : ['Dilemma', 'Q card', 'Event', 'Interrupt', 'Artifact', 'Doorway', 'Equipment'].includes(c.type)) continue;
      for (let seed = 1; seed <= SEEDS; seed++) try {
        const t = busy(c, seed * 31 + 5), { s } = t, random = seededRandom(seed * 977), say = `${name} #${seed}`;
        if (kind === 'face' || spec.face) {
          const planet = seed % 2, grp = planet ? t.at(t.here, 0, 'pl') : s.zones[t.at(t.here, 0, 'sp')].map((id) => `on:${id}`).find((z) => s.zones[z]?.length > 3);
          const id = t.put(c.id, 1, 'stage');
          s.attempt = { loc: t.loc(t.here), seat: 0, grp, cur: id, met: 1, began: s.zones[grp].length };
          begin(s, { id, kind: 'face', seat: 0 });
        } else if (kind === 'play') {
          const id = t.put(c.id, 0, 'stage'), list = targets(s, catalog, 0, id);
          begin(s, { id, kind: 'play', seat: 0, ...(list?.length && seed % 2 && { on: list[seed % list.length] }) });
        } else {
          const to = c.type === 'Personnel' ? t.at(t.here, 0, 'pl') : c.type === 'Mission' ? 'line' : t.at(t.here, 0, 'sp'), id = t.put(c.id, 0, to);
          if (spec.enters) begin(s, { id, kind: 'enters', seat: 0 });
        }
        t.act(0, { t: 'step', to: 'play', step: 'play' });
        settle(t, random, say);
        // Whatever it left behind has to survive being used, a few turns, and a few more events.
        for (let turn = 0; turn < 4 && s.phase === 'play'; turn++) {
          for (const id of Object.keys(s.cards)) if (s.phase === 'play' && s.cards[id]?.c === c.id && spec.use && (spec.use.where ? s.cards[id].z.startsWith(spec.use.where) : /^(table|at|on|pl|sp|line)/.test(s.cards[id].z))) { const who = spec.use.who === 'opp' ? 1 - s.cards[id].o : s.cards[id].o; t.act(who, { t: 'use', id, force: true }); settle(t, random, `${say} used`); }
          if (s.phase !== 'play') break;
          if (s.attempt) t.act(s.attempt.seat, { t: 'endAttempt', force: true });
          settle(t, random, say);
          for (const id of [...s.zones.stage]) t.act(s.cards[id].o, { t: 'move', ids: [id], to: `discard:${s.cards[id].o}`, force: true });
          if (s.phase === 'play') t.act(s.turn, { t: 'endTurn' });
          settle(t, random, `${say} turn ${turn}`);
        }
        const mine = Object.keys(s.cards).find((id) => s.cards[id].c === c.id && /^(table|at|on|pl|sp)/.test(s.cards[id].z));
        if (mine && s.phase === 'play') { t.act(0, { t: 'mute', id: mine }); t.act(0, { t: 'move', ids: [mine], to: `discard:${s.cards[mine].o}`, force: true }); settle(t, random, `${say} removed`); }
      } catch (err) { broken.push(`${name} #${seed}: ${err.stack.split('\n').slice(0, 5).join(' | ')}`); }
    }
    assert.deepEqual(broken, []);
  });
}
