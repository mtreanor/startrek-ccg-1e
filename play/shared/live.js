// What's true of a card right now: its statuses, and its numbers and skills once
// everything affecting them is counted.
//
// Two kinds of effect reach a card:
//   - from a card in play (Lower Decks, a phaser, a dilemma on a ship). These are worked
//     out fresh every time from what's on the table, so they end when that card goes.
//     `mute` on that card switches it off without moving it.
//   - statuses kept on the card itself, in card.fx, when nothing is left in play to show
//     for them. Each one is { i, k, by, t?, cure?, ... }:
//       t      when it ends: { w: 'start' | 'end', seat (null for either), n turns }
//       cure   what has to be present to lift it, written like a mission's requirements
//       solved it ends when the mission here is solved
import { checkRequires, num, skillsOf, teamOf } from './catalog.js';
import { CARDS } from './cards/index.js';
import { android } from './cards/facts.js';
import { inside, placeOf, zone } from './zones.js';

export const STATUSES = {
  stop: 'Stopped', stun: 'Stunned', off: 'Disabled', stasis: 'In stasis', captive: 'Captive', control: 'Controlled', away: 'Away',
  hold: 'Can’t move', orders: 'Under orders', timer: 'Countdown', stat: 'Numbers changed', skill: 'Skills changed', ident: 'Identity changed',
  safe: 'Protected', cloak: 'Cloaked', closed: 'Closed', mark: 'Marked',
};
const IDLE = new Set(['stop', 'stun', 'off', 'stasis', 'captive', 'away']);
const OUT = new Set(['off', 'stasis', 'captive', 'away']);
export const fxOf = (card) => card?.fx || [];
export const hasFx = (card, k) => fxOf(card).some((f) => f.k === k);
// Can't be used: no moving, no missions, no starting a fight.
export const idle = (card) => Boolean(card?.stop) || fxOf(card).some((f) => IDLE.has(f.k));
// Not even there as far as the rules go: can't defend, and lends nobody anything.
export const gone = (card) => fxOf(card).some((f) => OUT.has(f.k));

// A card with everything the texts ask about it, in one place.
export function ent(state, catalog, id, c) {
  const card = state.cards[id], z = zone(card.z);
  return { id, card, c: c || catalog.get(card.c), o: card.o, z: card.z, k: z.kind, host: z.kind === 'on' ? z.id : null, loc: card.z === 'line' ? id : placeOf(state, card.z), planet: (c || catalog.get(card.c))?.marks.some((m) => m.includes('Planet')), space: (c || catalog.get(card.c))?.marks.some((m) => m.includes('Space')) };
}

// Every face-up card in play whose text does something for as long as it's there.
const cache = new WeakMap();
export function sources(state, catalog) {
  if (state.me !== undefined && cache.has(state)) return cache.get(state); // what a browser gets never changes; the server's does
  const out = [];
  for (const id of Object.keys(state.cards)) {
    const card = state.cards[id];
    if (!card.up || card.mute || !inside(card.z) || card.z === 'stage' || card.z.startsWith('seeds:') || hasFx(card, 'closed')) continue;
    const c = catalog.get(card.c), spec = c && CARDS[c.name];
    if (!spec || !(spec.mod || spec.hold || spec.stops) || gone(card)) continue;
    out.push({ ...ent(state, catalog, id, c), spec });
  }
  if (state.me !== undefined) cache.set(state, out);
  return out;
}

export function helpers(state, catalog) {
  return {
    state, catalog,
    def: (id) => catalog.get(state.cards[id]?.c),
    // Personnel aboard, or in the same place, as printed.
    people: (z) => (state.zones[z] || []).filter((id) => state.cards[id].up && !gone(state.cards[id])).map((id) => catalog.get(state.cards[id].c)).filter((c) => c?.type === 'Personnel'),
    table: (seat, name) => (state.zones[`table:${seat}`] || []).some((id) => state.cards[id].up && !state.cards[id].mute && catalog.get(state.cards[id].c)?.name === name),
    anywhere: (name) => Object.values(state.cards).some((x) => x.up && inside(x.z) && !x.z.startsWith('seeds:') && !x.mute && catalog.get(x.c)?.name === name),
  };
}

const KEYS = ['integrity', 'cunning', 'strength', 'range', 'weapons', 'shields'];
const LABEL = { integrity: 'INTEGRITY', cunning: 'CUNNING', strength: 'STRENGTH', range: 'RANGE', weapons: 'WEAPONS', shields: 'SHIELDS' };
const sign = (n) => (n > 0 ? `+${n}` : `−${-n}`);

// Words for one change, like "STRENGTH +2, gains MEDICAL".
export function changeWords(a) {
  return [
    ...Object.entries(a.set || {}).map(([k, v]) => `${LABEL[k]} is ${v}`),
    ...Object.entries(a.s || {}).filter(([, v]) => v).map(([k, v]) => `${LABEL[k]} ${sign(v)}`),
    ...Object.entries(a.x || {}).map(([k, v]) => `${LABEL[k]} ×${v}`),
    ...(a.lose === 'all' ? ['no skills'] : a.lose === 'first' ? ['loses first skill'] : a.lose ? [`loses ${a.lose.join(', ')}`] : []),
    ...(Array.isArray(a.only) ? [`only ${a.only.join(' and ')}`] : []),
    ...(a.add?.length ? [`gains ${a.add.map(([s, n = 1]) => (n === 1 ? s : `${s} ×${n}`)).join(', ')}`] : []),
    ...(a.aff ? [`is ${a.aff.join('/')}`] : []), ...(a.cls ? [`is ${a.cls}`] : []), ...(a.gender ? [a.gender.toLowerCase()] : []),
    ...(a.au === true ? ['gains the Alternate Universe icon'] : a.au === false ? ['loses the Alternate Universe icon'] : []),
  ].join(', ');
}

// The card as it counts now. Unchanged cards come back exactly as printed.
export function live(state, catalog, id, from = sources(state, catalog)) {
  const card = state.cards[id], c = catalog.get(card?.c);
  if (!c || !['Personnel', 'Ship', 'Facility'].includes(c.type) || !inside(card.z)) return c;
  const changes = fxOf(card).filter((f) => f.s || f.set || f.x || f.add || f.lose || Array.isArray(f.only) || f.aff || f.cls || f.gender || f.au !== undefined).map((f) => ({ by: f.by, i: f.i, ...f }));
  const t = ent(state, catalog, id, c), h = from.length ? helpers(state, catalog) : null, once = new Set();
  for (const s of from) {
    if (!s.spec.mod) continue;
    const key = `${s.c.name}:${s.o}`;
    if (!s.spec.stack && once.has(key)) continue;
    const a = s.spec.mod(s, t, h);
    if (!a) continue;
    once.add(key);
    changes.push({ ...a, by: s.c.name, src: s.id });
  }
  if (!changes.length) return c;
  const out = { ...c, changes, ...(changes.some((a) => a.off) && { off: true }) };
  for (const k of KEYS) {
    if (!changes.some((a) => a.set?.[k] !== undefined || a.s?.[k] || a.x?.[k])) continue;
    let v = num(c[k] === '*' ? 0 : c[k]);
    for (const a of changes) if (a.set?.[k] !== undefined) v = a.set[k];
    for (const a of changes) v += a.s?.[k] || 0;
    for (const a of changes) v *= a.x?.[k] ?? 1;
    out[k] = k === 'integrity' || k === 'cunning' || k === 'strength' ? v : Math.max(0, v);
  }
  if (c.type === 'Personnel') {
    const was = skillsOf(c);
    let map = new Map(was);
    const less = (s, n) => { const left = (map.get(s) || 0) - n; if (left > 0) map.set(s, left); else map.delete(s); };
    for (const a of changes) {
      if (a.cls && a.cls !== c.classification) { if (c.classification) less(c.classification, 1); map.set(a.cls, (map.get(a.cls) || 0) + 1); out.classification = a.cls; }
      if (Array.isArray(a.only)) map = new Map(a.only.map((s) => [s, 1]));
      if (a.lose === 'all') map = new Map();
      else if (a.lose === 'first') { const s = firstSkill(c); if (s) less(s, Infinity); }
      else for (const s of a.lose || []) less(s, Infinity);
    }
    for (const a of changes) for (const [s, n = 1] of a.add || []) map.set(s, (map.get(s) || 0) + n);
    out.skillMap = map;
    for (const a of changes) { if (a.aff) out.aff = a.aff; if (a.gender) out.gender = a.gender; }
    const mark = changes.findLast((a) => a.au !== undefined);
    if (mark) out.marks = mark.au ? [...new Set([...c.marks, 'Alternate Universe'])] : c.marks.filter((m) => m !== 'Alternate Universe');
  }
  return out;
}
export const firstSkill = (c) => [...skillsOf({ ...c, skillMap: undefined, classification: '' }).keys()][0] || null;

// A group's cards as they count now.
export const liveTeam = (state, catalog, ids) => { const from = sources(state, catalog); return teamOf(ids.map((id) => live(state, catalog, id, from)).filter((c) => c && !c.off)); };

// "3 SCIENCE OR Tricorder", "android", "INTEGRITY>32": does this team have it?
export function meetsText(req, team) {
  const text = req.replace(/\b(\d+) ([A-Z][\w. ]*?)(?= OR |\s*\+|$)/g, '$2 x$1');
  const ways = checkRequires(text, team).map((way) => way.map((t) => {
    if (t.ok !== null) return t;
    const term = t.term.toLowerCase();
    if (term === 'android') return { ...t, ok: team.people.some(android) };
    if (term === 'soong-type android') return { ...t, ok: team.people.some((p) => android(p) && p.name !== 'Exocomp') };
    if (term === 'phaser' || term === 'disruptor') return { ...t, ok: team.cards.some((c) => c.type !== 'Personnel' && c.name.toLowerCase().includes(term)) || (term === 'phaser' && team.people.some((p) => /armed with .*phaser/i.test(p.skills || ''))) };
    if (term === 'v.i.p.') return { ...t, ok: (team.skills.get('V.I.P.') || 0) > 0 };
    return { ...t, ok: false };
  }));
  return { ok: ways.some((way) => way.every((t) => t.ok)), ways };
}

// Reasons a card can't make this move, from statuses and from cards in play.
export function held(state, catalog, m) {
  const out = [], card = state.cards[m.id];
  for (const f of fxOf(card)) if (['hold', 'orders'].includes(f.k) && (!f.only || f.only === m.how)) out.push(`${m.c.name} ${f.k === 'hold' ? `can’t ${f.only === 'beam' ? 'beam' : 'move'}` : 'is under orders'}${f.by ? ` (${f.by}${f.say ? `: ${f.say}` : ''})` : ''}.`);
  const h = helpers(state, catalog);
  for (const s of sources(state, catalog)) { const why = s.spec.hold?.(s, m, h); if (why) out.push(`${s.c.name}: ${why}`); }
  return [...new Set(out)];
}

// How long a status has left, in words.
export function timeLeft(f, names) {
  if (!f.t) return f.cure ? `until ${f.cure.replace(/ x(\d+)/g, ' ×$1')} present` : f.solved ? 'until the mission’s solved' : f.flash ? 'until a Q-Flash' : '';
  const any = f.t.seat === null || f.t.seat === undefined, n = f.t.n, ends = f.t.w === 'end';
  const time = n > 1 ? (any ? `${n} turns have ${ends ? 'ended' : 'started'}` : `${names[f.t.seat]} has ${ends ? 'ended' : 'started'} ${n} turns`)
    : any ? `${ends ? 'this' : 'the next'} turn ${ends ? 'ends' : 'starts'}` : `${names[f.t.seat]}’s turn ${ends ? 'ends' : 'starts'}`;
  return `${f.k === 'timer' ? 'when' : 'until'} ${time}${f.k !== 'timer' && f.cure ? `, or ${f.cure.replace(/ x(\d+)/g, ' ×$1')} present` : ''}`;
}

// One status in words: "Disabled", "STRENGTH +2 until the end of this turn".
export function fxWords(f, names) {
  const what = changeWords(f), label = STATUSES[f.k] || 'Marked', time = timeLeft(f, names);
  const main = ['stat', 'skill', 'ident'].includes(f.k) ? what || label : `${label}${f.only === 'beam' ? ' (beaming)' : ''}${what ? `, ${what}` : ''}`;
  return `${main}${f.say ? `: ${f.say}` : ''}${time ? `, ${time}` : ''}`;
}
