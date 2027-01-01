// What the game tests share: real card data, and a table to play on by card name.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyDeck, makeCatalog, sectionFor } from '../play/shared/catalog.js';
import { act, createState, sit } from '../play/shared/engine.js';
import { spanBetween } from '../play/shared/rules.js';

const json = (f) => JSON.parse(readFileSync(`public/data/${f}.json`, 'utf8'));
export const catalog = makeCatalog(json('cards'), json('text'));
export function seededRandom(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }

// Every card is in exactly one zone, and knows which.
export function sound(s) {
  const seen = new Set();
  for (const [z, ids] of Object.entries(s.zones)) for (const id of ids) { assert.ok(!seen.has(id), `${id} twice`); seen.add(id); assert.equal(s.cards[id].z, z); }
  assert.equal(seen.size, Object.keys(s.cards).length);
}

export function deckOf(name, ids) {
  const deck = { ...emptyDeck(), name };
  for (const id of ids) { assert.ok(catalog.has(id), id); const s = deck.cards[sectionFor(catalog.get(id))]; s[id] = (s[id] || 0) + 1; }
  return deck;
}

// A game where cards are called by their ids in the catalog. Nothing here can force a move.
export function table(decks, { first = 0, random = seededRandom(7) } = {}) {
  const env = { catalog, random }, s = createState({});
  decks.forEach((deck, i) => sit(s, i, { name: ['Kay', 'Fern'][i], deck }, env));
  s.first = s.turn = first;
  const t = {
    s, env,
    // One of a player's cards, wherever it is, or the one in a given zone.
    id: (c, seat, kind = '') => Object.keys(s.cards).find((k) => s.cards[k].c === c && (seat === undefined || s.cards[k].o === seat) && s.cards[k].z.startsWith(kind)) || assert.fail(`no ${c} ${kind}`),
    loc: (c) => s.zones.line.find((k) => s.cards[k].c === c),
    act(seat, action) { act(s, seat, action, env); sound(s); },
    move(seat, cards, to, kind) { t.act(seat, { t: 'move', ids: [cards].flat().map((c) => t.id(c, seat, kind)), to }); },
    refused(seat, action, why) {
      const before = JSON.stringify(s);
      let said;
      try { act(s, seat, action, env); } catch (err) { said = err; }
      assert.ok(said, `allowed: ${JSON.stringify(action)}`);
      assert.match(said.message, why);
      if (JSON.stringify(s) !== before) { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, JSON.parse(before)); }
      return said;
    },
    // Sets up a situation without playing up to it.
    put(c, seat, to, more = {}) {
      const id = Object.keys(s.cards).find((k) => s.cards[k].c === c && s.cards[k].o === seat && /^(deck|seed:)/.test(s.cards[k].z)) || t.id(c, seat), z = s.zones[s.cards[id].z];
      z.splice(z.indexOf(id), 1);
      (s.zones[to] ||= []).push(id);
      s.cards[id] = { c, o: seat, z: to, up: !/^(seeds|hand|deck)/.test(to), ...more };
      return id;
    },
    span: (a, b) => spanBetween(s, catalog, a, b),
  };
  return t;
}
