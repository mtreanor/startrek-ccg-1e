import { unseedable } from '../shared/rules.js';
import { spec } from '../shared/cards/index.js';
import { cloaks } from '../shared/cards/facts.js';
import { fxOf, fxWords, hasFx } from '../shared/live.js';
import { zone } from '../shared/zones.js';
import { THEMES, currentTheme, setTheme } from './themes.js';

const ask = (question, initial = '') => window.prompt(question, initial);
const askNumber = (question, initial, run) => { const a = ask(question, initial); if (a !== null && a.trim() !== '' && Number.isFinite(Number(a))) run(Math.trunc(Number(a))); };

// What can be done with the chosen cards.
export function cardMenu(t, ids, id) {
  const { v, me, def, act, catalog, send, startAim, setSel, setOpen, setBig, play, seats, setMarking } = t;
  const c = v.cards[id], d = def(id), many = ids.length > 1, z = zone(c.z);
  const move = (to, extra) => act({ t: 'move', ids, to, ...extra });
  const board = !['hand', 'deck', 'discard', 'out', 'bonus', 'seed', 'mis', 'qdeck', 'tent'].includes(z.kind);
  const out = [{ title: many ? `${ids.length} cards` : d?.name || 'Face-down card' }];
  const add = (label, run) => out.push({ label, run });
  const own = ids.every((k) => v.cards[k].o === me);

  if (!many && unseedable(v, me, id, catalog).phase) { add('Take back, to seed again', () => act({ t: 'unseed', id })); out.push('-'); }
  const s = spec(d), use = s?.use;
  // What this card's own text lets its player choose to do, and what's been done to it.
  const powers = () => {
    if (many || v.phase !== 'play') return;
    if (use && (use.where ? z.kind === use.where : board) && (use.who === 'any' || v.solo || (use.who === 'opp') === (c.o !== me)) && !c.mute) add(use.label, () => act({ t: 'use', id }));
  };
  const marks = () => {
    if (v.phase !== 'play') return;
    add('Add a status…', () => setMarking(ids));
    if (many) return;
    for (const f of fxOf(c)) add(`Remove: ${fxWords(f, seats)}`, () => act({ t: 'dropStatus', id, i: f.i }));
    if (s && (s.mod || s.hold || s.stops || s.tick)) add(c.mute ? 'Use its effect again' : 'Ignore this card’s effect', () => act({ t: 'mute', id }));
  };
  if (c.z === 'line') {
    powers();
    add('Show this location', () => setOpen(`loc:${id}`));
    add('Look closer', () => setBig(id));
    add('Point it out', () => send({ t: 'point', id }));
    out.push('-');
    add('Counter +1', () => act({ t: 'count', id, by: 1 }));
    if (c.n) add('Counter −1', () => act({ t: 'count', id, by: -1 }));
    marks();
    add('Write a note…', () => { const a = ask('Note on this mission:', c.note || ''); if (a !== null) act({ t: 'note', id, text: a }); });
    return out;
  }
  if (!board && !many && ['hand', 'seed', 'mis'].includes(z.kind) && own) add('Play', () => play(id));
  powers();
  add(board ? 'Move to…' : 'Put somewhere…', () => startAim(ids, `Choose where to put ${many ? `${ids.length} cards` : d?.name || 'the card'}`));
  if (!many && d) add('Look closer', () => setBig(id));
  if (board) {
    add('Point it out', () => send({ t: 'point', id }));
    out.push('-');
    if (/^(pl|sp|on)/.test(c.z)) add('Select everyone here', () => setSel(new Set((v.zones[c.z] || []).filter((k) => v.cards[k].o === c.o && def(k)?.type !== 'Ship' && def(k)?.type !== 'Facility'))));
    if ((v.zones[`on:${id}`] || []).length) add('Show who’s aboard', () => setOpen(`on:${id}`));
    add(c.stop ? 'Unstop' : 'Stop until next turn', () => act({ t: 'stop', ids, on: !c.stop }));
    marks();
    if (d?.type === 'Ship' || d?.type === 'Facility') {
      add(c.dmg ? 'Mark repaired' : 'Mark damaged', () => act({ t: 'damage', ids }));
      add('Attack…', () => startAim(ids, `${d.name} fires on…`, (drop) => { if (drop.startsWith('card:')) act({ t: 'battle', kind: 'ship', ids, target: drop.slice(5) }); }));
    }
    if (d?.type === 'Ship') {
      if (cloaks(d) && !many) add(hasFx(c, 'cloak') ? 'Decloak' : 'Cloak', () => act({ t: 'cloak', id }));
      add('Change RANGE used…', () => askNumber('RANGE used this turn:', String(c.used || 0), (n) => act({ t: 'range', id, used: n })));
      if (z.kind === 'on' && def(z.id)?.type === 'Facility') add('Undock', () => move(v.cards[z.id].z));
    }
    add(c.up ? 'Turn face down' : 'Turn face up', () => act({ t: 'flip', ids }));
    add('Counter +1', () => act({ t: 'count', id, by: 1 }));
    if (c.n) add('Counter −1', () => act({ t: 'count', id, by: -1 }));
    add('Write a note…', () => { const a = ask('Note on this card:', c.note || ''); if (a !== null) act({ t: 'note', id, text: a }); });
  } else if (own && d) add(many ? 'Show them to your opponent' : 'Show to your opponent', () => act({ t: 'show', ids }));
  out.push('-');
  const pile = (kind, label, extra) => { if (z.kind !== kind || extra) add(label, () => move(`${kind}:${c.o}`, extra)); };
  const all = (...types) => ids.every((k) => types.includes(def(k)?.type));
  pile('discard', !board ? 'Discard' : all('Personnel') ? 'Killed: discard' : all('Ship', 'Facility') ? 'Destroyed: discard, with everyone aboard' : 'Discard');
  if (own || board) {
    pile('hand', own ? 'Take into hand' : 'Return to owner’s hand');
    const deck = d?.type === 'Q card' ? 'qdeck' : 'deck';
    add('Put on top of the deck', () => move(`${deck}:${c.o}`, { index: 0 }));
    add('Put on the bottom of the deck', () => move(`${deck}:${c.o}`, { index: -1 }));
  }
  pile('out', 'Place out of play');
  return out;
}

export function pileMenu(t, where, links) {
  const { v, me, act, seats, setPile } = t;
  const [kind, s] = where.split(':'), seat = Number(s), mine = seat === me;
  const out = [], add = (label, run) => out.push({ label, run });
  const top = (n) => act({ t: 'look', pile: kind, seat, n });
  if (kind === 'more') {
    add('Roll a die', () => act({ t: 'roll', sides: 6 }));
    add('Flip a coin', () => act({ t: 'roll', sides: 2 }));
    add(v.show[me] ? 'Hide my hand again' : 'Play with my hand face up', () => act({ t: 'showHand' }));
    if (v.phase === 'play') { out.push('-'); add('Say “Devidian Door”', () => act({ t: 'devidian' })); add('End turn without drawing', () => act({ t: 'endTurn', draw: false })); if (v.step !== 'play') add('Go back to card plays', () => act({ t: 'step', step: 'play' })); }
    out.push('-', { title: 'Theme' });
    for (const [id, t] of Object.entries(THEMES)) add(`${id === currentTheme() ? '✓ ' : ''}${t.label}`, () => setTheme(id));
    out.push('-');
    const copy = (link) => () => navigator.clipboard.writeText(link).catch(() => {});
    add('Copy my link', copy(links.mine));
    if (links.theirs) add(`Copy ${seats[1 - me]}’s link`, copy(links.theirs));
    if (v.phase !== 'over') {
      add('End the game early', () => act({ t: 'finish' }));
      add('Concede', () => window.confirm('Concede this game?') && act({ t: 'finish', concede: true }));
    }
    return out;
  }
  if (kind === 'score') {
    out.push({ title: `${seats[seat]}: ${v.score[seat] + (v.extra?.[seat] || 0)} points${v.extra?.[seat] ? ` (${v.extra[seat]} from cards in play)` : ''}` });
    for (const n of [5, 10, -5]) add(`${n > 0 ? 'Add' : 'Take away'} ${Math.abs(n)}`, () => act({ t: 'score', seat, by: n }));
    add('Another amount…', () => askNumber('Points to add (use − to take away):', '', (n) => act({ t: 'score', seat, by: n, why: ask('What for? (optional)') || '' })));
    return out;
  }
  if (kind === 'hand') {
    out.push({ title: `${seats[seat]}’s hand` });
    if ((v.zones[where] || []).length) add('See the cards they’ve shown', () => setPile(where));
    add('Discard one at random', () => act({ t: 'random', hand: seat }));
    return out;
  }
  if (!['deck', 'qdeck', 'tent'].includes(kind)) { add('Look through', () => setPile(where)); if (mine && kind === 'discard') add('Shuffle the pile', () => act({ t: 'shuffle', pile: 'discard' })); return out; }
  out.push({ title: `${mine ? 'Your' : `${seats[seat]}’s`} ${{ deck: 'draw deck', qdeck: 'Q-Continuum', tent: 'Q’s Tent' }[kind]}: ${v.counts[where] || 0} cards` });
  if (kind === 'deck' && mine) {
    add('Draw a card', () => act({ t: 'draw' }));
    add('Draw several…', () => askNumber('How many cards?', '2', (n) => act({ t: 'draw', n })));
  }
  if (kind === 'tent') { if (mine) add('Look inside', () => setPile(where)); return out; }
  if (kind === 'qdeck' && !mine) add('Q-Flash: turn over cards…', () => askNumber('How many cards? (One for each personnel facing it.)', '3', (n) => act({ t: 'deal', pile: 'qdeck', seat, n })));
  else add('Turn over the top card', () => act({ t: 'deal', pile: kind, seat, n: 1 }));
  add('Look at the top cards…', () => askNumber('How many cards?', '3', top));
  if (mine) { add('Look through it all', () => act({ t: 'look', pile: kind })); add('Shuffle', () => act({ t: 'shuffle', pile: kind })); }
  return out;
}
