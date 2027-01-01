// Walks players through what a card says.
//
// A card's entry (see cards/) is a plain function that reads the table through `g` and
// says what should happen. Nothing is changed while it runs. When it needs a choice or a
// random pick that hasn't been made yet it stops there, and that question is put to a
// player; the answer is kept and the function runs again from the top. Once it gets to
// the end, its list of consequences is the plan, which a player can carry out, change or
// set aside to do by hand.
import { num, skillsOf } from './catalog.js';
import { CARDS, spec } from './cards/index.js';
import { isQ } from './cards/facts.js';
import { ent, fxOf, fxWords, gone, helpers, idle, live, liveTeam, meetsText, sources } from './live.js';
import { rangeLeft, spanBetween } from './rules.js';
import { inside, under, zone } from './zones.js';

const STOP = Symbol('waiting for an answer');
const idsOf = (list) => [...new Set((Array.isArray(list) ? list : [list]).filter(Boolean).map((x) => (typeof x === 'string' ? x : x.id)))];
const ALL_SKILLS = ['OFFICER', 'ENGINEER', 'MEDICAL', 'SCIENCE', 'SECURITY', 'Anthropology', 'Archaeology', 'Astrophysics', 'Biology', 'Computer Skill', 'Cybernetics', 'Diplomacy', 'Empathy', 'Exobiology', 'Geology', 'Greed', 'Honor', 'Leadership', 'Mindmeld', 'Music', 'Navigation', 'Physics', 'Stellar Cartography', 'Transporter Skill', 'Treachery', 'Youth'];

// What can this card be played on? null when it isn't played on anything.
export function targets(state, catalog, seat, id) {
  const s = spec(catalog.get(state.cards[id]?.c));
  if (!s?.on) return null;
  const h = { ...helpers(state, catalog), seat }, from = sources(state, catalog);
  const good = (k) => { const x = state.cards[k]; if (k === id || !x || x.c === undefined || (!x.up && x.z !== 'line') || fxOf(x).some((f) => f.k === 'away')) return false; try { return Boolean(s.on(ent(state, catalog, k, live(state, catalog, k, from)), h)); } catch { return false; } };
  return Object.keys(state.cards).filter((k) => (inside(state.cards[k].z) || (s.piles && state.cards[k].z.startsWith('discard'))) && good(k));
}

// Points a player has for cards that are in play, on top of those they've scored.
export function bonusPoints(state, catalog, seat) {
  const h = helpers(state, catalog);
  let n = 0;
  for (const [id, x] of Object.entries(state.cards)) {
    if (!x.up || x.mute || !inside(x.z) || x.z === 'stage' || x.z.startsWith('seeds:')) continue;
    const c = catalog.get(x.c), f = spec(c)?.worth;
    if (f && (x.o === seat || (c.name === 'Ressikan Flute' && h.anywhere('Tijuana Crass')))) n += f(ent(state, catalog, id, c), h);
  }
  return n;
}

// What a mission pays, when its points are worked out.
export function missionPoints(state, catalog, loc, grp, seat) {
  const m = catalog.get(state.cards[loc].c), f = spec(m)?.points;
  if (state.cards[loc].worth !== undefined) return state.cards[loc].worth;
  if (!f || !grp) return /^-?\d+$/.test(m.points || '') ? Number(m.points) : null;
  const team = liveTeam(state, catalog, crewOf(state, grp, seat));
  return f({ team, has: (r) => meetsText(r, team).ok });
}
const crewOf = (state, grp, seat) => (state.zones[grp] || []).flatMap((id) => [id, ...under(state, id)]).filter((id) => state.cards[id].o === seat && state.cards[id].up && !idle(state.cards[id]));

// ---- Running a card's program ----
export function evaluate(state, catalog, gd) {
  const out = { ops: [], notes: [], checks: [], q: null, leave: {} };
  const card = state.cards[gd.id], c = catalog.get(card?.c);
  if (!c) return out;
  const s = spec(c) || {}, h = helpers(state, catalog), from = sources(state, catalog);
  const e = (id) => ent(state, catalog, id, live(state, catalog, id, from));
  const ids = Object.keys(state.cards).filter((id) => inside(state.cards[id].z) && !state.cards[id].z.startsWith('seeds:') && (state.cards[id].up || state.cards[id].z === 'line') && !fxOf(state.cards[id]).some((f) => f.k === 'away'));
  let all = null, step = 0;
  const everyone = () => (all ||= ids.map(e).filter((x) => x.c));
  const at = gd.kind === 'face' ? state.attempt || state.flash || {} : {}, grp = at.grp, self = ent(state, catalog, gd.id, c);
  const loc = at.loc || self.loc, seat = gd.seat, team = grp ? liveTeam(state, catalog, crewOf(state, grp, seat)) : liveTeam(state, catalog, []);
  const push = (op) => { if (!op.ids || op.ids.length) out.ops.push(op); };
  const line = state.zones.line, twice = (n) => (gd.double ? n * 2 : n);
  const stopAt = (q) => { out.q = q; throw STOP; };
  // The next answer, if there's one that still makes sense. If not, everything after it is forgotten too.
  const answer = (q, ok) => { if (step < gd.answers.length && ok(gd.answers[step])) return gd.answers[step++]; gd.answers.length = Math.min(gd.answers.length, step); return stopAt(q); };
  const distance = (a, b) => (a === b ? 0 : spanBetween(state, catalog, a, b));
  const due = gd.i && fxOf(card).find((f) => f.i === gd.i);

  const g = {
    state, id: gd.id, card, c, seat, opp: 1 - seat, turn: state.turn, opp2: 1 - state.turn, grp, loc, on: gd.on, team, ops: out.ops, trip: state.trip, moved: gd.moved || [], dead: gd.dead || [], scorer: gd.scorer, by: gd.by ?? seat, struckBack: gd.struckBack,
    ship: grp && zone(grp).kind === 'on' ? zone(grp).id : null, mission: loc && catalog.get(state.cards[loc]?.c),
    crew: grp ? crewOf(state, grp, seat).map(e).filter((x) => x.c?.type === 'Personnel' && !x.c.off) : [],
    isQ, def: (id) => catalog.get(state.cards[id]?.c), live: (id) => e(id).c, ent: e, me: () => e(gd.id), holder: () => (self.host && state.cards[self.host] ? e(self.host) : null),
    ents: (f) => everyone().filter(f), missions: (f) => line.map(e).filter(f), name: (k) => state.seats[k]?.name || 'Your opponent',
    aboard: (id) => (state.zones[`on:${id}`] || []).filter((k) => state.cards[k].up && !gone(state.cards[k])).map(e).filter((x) => x.c?.type === 'Personnel'), inside: (id) => under(state, id),
    gear: () => crewOf(state, grp, seat).filter((id) => ['Equipment', 'Artifact'].includes(catalog.get(state.cards[id].c).type)),
    hand: (k) => [...(state.zones[`hand:${k}`] || [])], pile: (kind, k) => [...(state.zones[`${kind}:${k}`] || [])], seedsLeft: () => (state.zones[`seeds:${loc}`] || []).filter((id) => !state.cards[id].up),
    table: (k, name) => h.table(k, name), anywhere: h.anywhere, skills: (id) => [...skillsOf(e(id).c)], allSkills: () => ALL_SKILLS, flag: (k) => state.today?.[k],
    crewHas: (id, req) => meetsText(req, liveTeam(state, catalog, crewOf(state, `on:${id}`, state.cards[id].o))).ok, groupHas: (z, req) => meetsText(req, liveTeam(state, catalog, crewOf(state, z, state.cards[(state.zones[z] || [])[0]]?.o))).ok,
    has: (req) => meetsText(req, team).ok,

    // Does the team have this? Shown to both players.
    need: (req) => { const r = meetsText(req, team); out.checks.push({ req, ok: r.ok }); return r.ok; },
    sure: (text, ok) => { out.checks.push({ req: text, ok: Boolean(ok) }); return Boolean(ok); },
    say: (text) => { out.notes.push(text); },

    // ---- Choices ----
    pick: (who, list, text, n = 1, { upTo = false, blind = false } = {}) => {
      let pool = idsOf(list); n = upTo ? Math.min(n, pool.length) : Math.min(twice(n), pool.length);
      if (n < 1) return [];
      if (pool.length === n && !upTo) return pool;
      if (pool.some((id) => /^(deck|tent|qdeck)/.test(state.cards[id].z))) pool = pool.sort((a, b) => g.def(a).name.localeCompare(g.def(b).name) || a.localeCompare(b)); // never in the deck's own order
      return answer({ type: 'pick', who, text, from: pool, n, upTo, blind }, (v) => Array.isArray(v) && new Set(v).size === v.length && v.every((id) => pool.includes(id)) && (upTo ? v.length > 0 && v.length <= n : v.length === n));
    },
    rand: (list, n, text, { hidden = false } = {}) => {
      const pool = idsOf(list); n = Math.min(twice(n), pool.length);
      if (n < 1) return [];
      if (pool.length === n) return pool;
      return answer({ type: 'rand', who: seat, text: `${n === 1 ? 'One' : n} of ${pool.length} ${text}`, from: pool, n, hidden }, (v) => Array.isArray(v) && v.length === n && v.every((id) => pool.includes(id)));
    },
    ask: (who, text, options) => (options.length === 1 ? options[0][0] : answer({ type: 'ask', who, text, options }, (v) => options.some(([k]) => k === v))),
    choose: (who, text, options, n) => (options.length <= n ? options : answer({ type: 'choose', who, text, options, n }, (v) => Array.isArray(v) && v.length === n && new Set(v).size === n && v.every((x) => options.includes(x)))),
    num: (who, text, min, max) => answer({ type: 'num', who, text, min, max }, (v) => Number.isInteger(v) && v >= min && v <= max),
    place: (who, text, zones) => g.ask(who, text, zones.map((z) => { const p = zone(z); return [z, p.kind === 'on' ? g.def(p.id).name : `${p.kind === 'pl' ? 'The planet at ' : p.kind === 'sp' ? 'Space at ' : ''}${g.def(p.loc).name}`]; })),

    // ---- Consequences ----
    kill: (list) => {
      let dead = idsOf(list).map((id) => gd.swap?.[id] || id).filter((id) => state.cards[id] && !gd.spare?.includes(id));
      const saved = (why, ok) => { const k = dead.filter(ok); if (k.length) { g.say(`${why} saves ${k.length === 1 ? g.def(k[0]).name : `${k.length} people`}.`); dead = dead.filter((id) => !k.includes(id)); } };
      saved('Genetronic Replicator', (id) => { const x = state.cards[id]; return x.z.startsWith('pl:') && h.table(x.o, 'Genetronic Replicator') && meetsText('MEDICAL x2', liveTeam(state, catalog, crewOf(state, x.z, x.o))).ok; });
      if (dead.length === 1 && state.cards[dead[0]].z.startsWith('on:')) { const z = state.cards[dead[0]].z, doe = (state.zones[z] || []).find((id) => id !== dead[0] && g.def(id)?.name === 'John Doe' && !gone(state.cards[id])); if (doe && !state.today?.doe) { saved('John Doe', () => true); g.today('doe'); } }
      push({ op: 'kill', ids: dead });
    },
    drop: (list) => push({ op: 'drop', ids: idsOf(list).filter((id) => state.cards[id]) }), out: (list) => push({ op: 'out', ids: idsOf(list) }), nullify: (list) => push({ op: 'nullify', ids: idsOf(list) }),
    wreck: (id, all) => id && push({ op: 'wreck', id, all }), damage: (id) => id && push({ op: 'damage', id }), fix: (id) => push({ op: 'fix', id }),
    stop: (list, n) => push({ op: 'stop', ids: idsOf(list), ...(n && { t: g.end(seat, n) }) }), unstop: (list) => push({ op: 'unstop', ids: idsOf(list) }),
    fx: (list, fx) => push({ op: 'fx', ids: idsOf(list), fx: { by: c.name, ...fx } }), unfx: (list, k) => push({ op: 'unfx', ids: idsOf(list), k }), cure: (list, by) => push({ op: 'cure', ids: idsOf(list), by }),
    score: (k, by) => by && push({ op: 'score', seat: k, by }), move: (list, to) => push({ op: 'move', ids: idsOf(list), to }), carry: (id, to) => push({ op: 'move', ids: [id], to }), fly: (id, to) => push({ op: 'fly', id, to }), hide: (list, to, where) => push({ op: 'hide', ids: idsOf(list), to: to || `at:${where}` }),
    draw: (k, n) => n && push({ op: 'draw', seat: k, n }), toHand: (list) => push({ op: 'hand', ids: idsOf(list) }), toDeck: (list, where, mix) => push({ op: 'deck', ids: idsOf(list), where, mix }), shuffle: (k) => push({ op: 'shuffle', seat: k }), look: (z, n = 0, order) => push({ op: 'look', seat, z, n, order }), show: (list) => push({ op: 'show', ids: idsOf(list) }),
    captive: (list, k) => push({ op: 'captive', ids: idsOf(list), seat: k }), control: (list, k, t, till) => push({ op: 'control', ids: idsOf(list), seat: k, t, till }),
    again: (k) => push({ op: 'again', seat: k }), endTurn: () => push({ op: 'endTurn' }), delay: () => push({ op: 'quiet', key: 'delay', v: true }), count: (id, by) => push({ op: 'count', id, by }), range: (id, used) => push({ op: 'range', id, used }), worth: (id, n) => push({ op: 'worth', id, n }), shut: (id, k) => push({ op: 'shut', id, seat: k }), shift: (id, to) => push({ op: 'shift', id, to }), forfeit: (k) => push({ op: 'forfeit', seat: k }),
    stake: (by) => push({ op: 'quiet', key: 'stake', v: { seat, by } }), today: (key) => push({ op: 'quiet', today: key }), gateway: (w) => push({ op: 'quiet', key: 'gateway', v: { seat, ids: idsOf(w) } }), owe: (k) => push({ op: 'quiet', owes: k }), skipDraw: (k) => push({ op: 'quiet', today: `nodraw:${k}`, keep: k !== state.turn || c.name === "Samuel Clemens' Pocketwatch" }), replay: (k) => push({ op: 'replay', seat: k }), free: () => {}, spent: () => push({ op: 'quiet', today: `use:${gd.id}` }), usedNow: () => Boolean(state.today?.[`use:${gd.id}`]),
    flash: (n) => push({ op: 'flash', n }), more: (n) => push({ op: 'more', n }), flashEnd: (to) => push({ op: 'flashEnd', to }), afterFlash: () => push({ op: 'quiet', after: true }),
    rebattle: () => push({ op: 'rebattle' }), battleBonus: (k, by) => push({ op: 'bonus', seat: k, by }),
    double: () => push({ op: 'tell', how: 'double' }), spare: (id) => push({ op: 'tell', how: 'spare', id }), swap: (a, b) => push({ op: 'tell', how: 'swap', id: a, to: b }),
    pending: (kind) => { const prev = state.guides?.[state.guides.length - 2]; return prev ? evaluate(state, catalog, { ...prev, answers: [...prev.answers] }).ops.find((o) => o.op === kind) : null; },
    borg: (id) => {
      const n = (state.zones[`on:${id}`] || []).map(g.def).filter((x) => x?.name === 'Rogue Borg Mercenaries').length + (self.host === id ? 0 : 1), crew = g.aboard(id), owner = state.cards[id].o;
      if (n < 3 && h.table(owner, 'Intruder Force Field')) { g.say('Intruder Force Field: fewer than three Rogue Borg have no effect.'); return; }
      const twice2 = (state.zones[`on:${id}`] || []).some((k) => under(state, k).some((u) => g.def(u)?.name === 'Crosis')) ? 2 : 1, b = n * n * twice2, t = crew.reduce((a, x) => a + num(x.c.strength), 0);
      g.say(`Rogue Borg STRENGTH ${b} against the crew’s ${t}.`);
      if (b > t) g.kill(g.rand(crew, 1, 'is killed')); else if (t > b) { const gang = (state.zones[`on:${id}`] || []).filter((k) => g.def(k).name === 'Rogue Borg Mercenaries'); g.drop(gang.length ? [gang[0]] : [gd.id]); }
    },

    // ---- How long ----
    endOf: (k, n) => ({ w: 'end', seat: k, n }), end: (k, n) => ({ w: 'end', seat: k, n: n + (state.turn === k ? 1 : 0) }), ends2: (n) => ({ w: 'end', seat: null, n }),

    // ---- The spaceline ----
    distance, steps: (a, b) => Math.abs(line.indexOf(a) - line.indexOf(b)), ends: () => [...new Set([line[0], line.at(-1)])], farFrom: (x) => (distance(x, line[0]) > distance(x, line.at(-1)) ? line[0] : line.at(-1)), farEnd: () => g.farFrom(loc),
    furthestPlanet: () => g.missions((m) => m.planet && m.id !== loc).sort((a, b) => distance(loc, b.id) - distance(loc, a.id))[0]?.id || null, inRange: (id, to) => distance(e(id).loc, to) <= rangeLeft(state, catalog, id),
    walk: (a, b, range) => { const step2 = Math.sign(line.indexOf(b) - line.indexOf(a)); let i = line.indexOf(a), left = range; while (line[i] !== b) { const s2 = distance(line[i], line[i + step2]); if (s2 > left) break; left -= s2; i += step2; } return line[i]; },
    borgStep: () => { const i = line.indexOf(loc), dir = card.dir || (i >= line.length / 2 ? -1 : 1); if (!card.dir) push({ op: 'quiet', set: gd.id, key: 'dir', v: dir }); return line[i + dir] || null; }, calmBorg: () => Boolean(state.today?.calm), borgWeapons: () => (state.today?.borg16 ? 16 : 24), solvedPlague: () => line.some((id) => g.def(id).name === 'Plague Planet' && state.cards[id].solved !== undefined),

    // ---- What becomes of the card itself ----
    pass: (stopped) => { out.leave.how = 'pass'; if (stopped) out.leave.stop = true; }, over: () => { out.leave.how = 'over'; }, stay: () => { out.leave.how = 'stay'; }, halt: (stop = true) => { out.leave.how = 'halt'; out.leave.stop = stop; }, put: (z) => { out.leave.put = z; },
  };

  const settle = () => { if (gd.kind === 'face' && !out.leave.how && !out.leave.put) g.over(); };
  try {
    if (gd.kind === 'face') {
      const skip = g.ship && fxOf(state.cards[g.ship]).find((f) => f.skip === c.type);
      const from2 = grp && crewOf(state, grp, seat).find((id) => CARDS[g.def(id).name]?.nulls?.includes(c.name) && !(g.def(id).name === 'Sakkath'));
      if (skip) { g.say(`${skip.by}: the first dilemma is discarded.`); push({ op: 'unfxi', id: g.ship, i: skip.i }); g.over(); } else if (from2) { g.say(`${g.def(from2).name} nullifies it.`); if (g.def(from2).name === 'Marouk') g.score(seat, 3); g.over(); } else s.face?.(g);
    } else if (gd.kind === 'due') runDue(g, due, s);
    else if (gd.kind === 'use') s.use?.run(g);
    else if (gd.kind === 'tick') s.tick?.run(g);
    else if (gd.kind === 'play') {
      let other = false;
      if (s.on) {
        const list = targets(state, catalog, seat, gd.id), can = s.or?.when(g);
        if (can && !(gd.on && list.includes(gd.on))) other = !list.length || g.ask(seat, c.name, [['on', `Play it on ${s.onText}`], ['or', s.alt ? `Use it to ${s.alt}` : 'Nullify the card just played']]) === 'or';
        if (!other) {
          if (!(gd.on && (list.includes(gd.on) || card.z !== 'stage'))) {
            if (!list.length) { g.say(`There’s nothing to play it on. It needs ${s.onText}.`); if (card.z === 'stage') g.toHand([gd.id]); throw STOP; }
            [g.on] = answer({ type: 'pick', who: s.onWho === 'opp' ? g.opp : seat, text: `Choose ${s.onText}`, from: list, n: 1 }, (v) => Array.isArray(v) && v.length === 1 && list.includes(v[0]));
          }
          out.on = g.on;
        }
      }
      if (other) s.or.run(g); else s.play?.(g);
    } else s[gd.kind]?.(g);
    settle();
  } catch (err) { if (err !== STOP) { out.error = true; out.q = null; out.ops = []; out.notes = ['The game couldn’t work this one out. Do it by hand.']; if (gd.strict) throw err; } }
  return out;
}

// Something's time has come.
function runDue(g, f, s) {
  if (!f) return;
  const host = g.holder(), self = g.me();
  const gear = ['Personnel'].includes(self.c.type) ? self : host;
  if (f.cure && gear) {
    const z = self.c.type === 'Personnel' ? self.z : `on:${host.id}`;
    if (g.groupHas(z, f.cure)) { g.say('Cured in time.'); if (f.drop) g.drop([g.id]); else g.ops.push({ op: 'unfxi', id: g.id, i: f.i }); return; }
  }
  if (f.every) g.ops.push({ op: 'renew', id: g.id, i: f.i, n: f.every }); else if (f.then !== 'coalesce') g.ops.push({ op: 'unfxi', id: g.id, i: f.i });
  switch (f.then) {
    case 'kill': g.kill([g.id]); break;
    case 'wreck': if (host) g.wreck(host.id); g.drop([g.id]); break;
    case 'damage': if (host) g.damage(host.id); break;
    case 'discard': g.drop([g.id]); break;
    case 'everyone': g.kill(g.ents((e) => e.c.type === 'Personnel' && e.k !== 'stage')); g.drop([g.id]); break;
    case 'blast': for (const e of g.ents((x) => x.c.type === 'Ship' && x.loc === self.loc && x.id !== g.id && num(x.c.shields) < 8)) g.damage(e.id); g.wreck(g.id); break;
    case 'sink': if (host && !(num(host.c.shields) > 4)) g.wreck(host.id); else g.say('SHIELDS over 4, so the ship holds its orbit.'); g.drop([g.id]); break;
    case 'home': g.move([g.id], `on:${f.home}`); break;
    case 'coalesce': g.ops.push({ op: 'unfxi', id: g.id, i: f.i }); s.due(g); break;
    default:
  }
}

// ---- In words ----
export function opWords(o, name, seats, { where }) {
  const list = (ids) => { const n = ids.map(name), short = n.length > 5 ? [...n.slice(0, 4), `${n.length - 4} more`] : n; return short.length < 2 ? short.join('') : `${short.slice(0, -1).join(', ')} and ${short.at(-1)}`; };
  const many = o.ids?.length > 1, are = many ? 'are' : 'is';
  switch (o.op) {
    case 'kill': return `${list(o.ids)} ${are} killed`;
    case 'drop': return `${list(o.ids)} ${are} discarded`;
    case 'nullify': return `${list(o.ids)} ${are} nullified`;
    case 'out': return `${list(o.ids)} ${many ? 'go' : 'goes'} out of play`;
    case 'wreck': return `${name(o.id)} is destroyed, with everyone aboard`;
    case 'damage': return `${name(o.id)} is damaged, or destroyed if it already was`;
    case 'fix': return `${name(o.id)} is repaired`;
    case 'stop': return `${list(o.ids)} ${are} stopped${o.t ? ` for ${o.t.n - 1 || 1} more ${o.t.n - 1 > 1 ? 'turns' : 'turn'}` : ''}`;
    case 'unstop': return `${list(o.ids)} can act again`;
    case 'fx': return `${list(o.ids)}: ${fxWords(o.fx, seats)}`;
    case 'unfx': return `${list(o.ids)} ${are} freed from that`;
    case 'cure': return `${list(o.ids)} ${are} cured`;
    case 'score': return `${seats[o.seat]} ${o.by > 0 ? 'scores' : 'loses'} ${Math.abs(o.by)} ${Math.abs(o.by) === 1 ? 'point' : 'points'}`;
    case 'move': case 'hide': return `${list(o.ids)} ${many ? 'go' : 'goes'} to ${where(o.to)}`;
    case 'fly': return `${name(o.id)} flies to ${name(o.to)}`;
    case 'draw': return `${seats[o.seat]} draws ${o.n} ${o.n === 1 ? 'card' : 'cards'}`;
    case 'hand': return `${list(o.ids)} ${many ? 'go' : 'goes'} to hand`;
    case 'deck': return `${list(o.ids)} ${many ? 'go' : 'goes'} on the ${o.where} of the deck`;
    case 'shuffle': return `${seats[o.seat]}’s deck is shuffled`;
    case 'look': return `${seats[o.seat]} looks at ${where(o.z)}`;
    case 'show': return `${list(o.ids)} ${are} shown`;
    case 'captive': return `${seats[o.seat]} captures ${list(o.ids)}`;
    case 'control': return `${seats[o.seat]} takes control of ${list(o.ids)}${o.t ? ' for now' : ''}`;
    case 'again': return `${seats[o.seat]} takes a double turn next`;
    case 'endTurn': return 'The turn ends';
    case 'count': return `The counter on ${name(o.id)} goes ${o.by > 0 ? 'up' : 'down'}`;
    case 'range': return `${name(o.id)} has all its RANGE again`;
    case 'worth': return `${name(o.id)} is now worth ${o.n} points`;
    case 'shut': return `${seats[o.seat]} has to try a different mission before this one`;
    case 'shift': return `${name(o.id)} moves next to ${name(o.to)}`;
    case 'forfeit': return `${seats[o.seat]} forfeits the game`;
    case 'replay': return `${seats[o.seat]} may play another card`;
    case 'flash': return `A Q-Flash: ${o.n} ${o.n === 1 ? 'card' : 'cards'} from the other player’s Q-Continuum`;
    case 'more': return `${o.n} more Q ${o.n === 1 ? 'card' : 'cards'} to face`;
    case 'flashEnd': return 'The Q-Flash ends, and is seeded elsewhere';
    case 'rebattle': return 'The battle is worked out again';
    case 'bonus': return `${seats[o.seat]}’s side gets STRENGTH +${o.by}`;
    case 'renew': return 'It will happen again next turn';
    case 'tell': return o.how === 'double' ? 'Its effect is doubled' : o.how === 'spare' ? `${name(o.id)} is saved` : `${name(o.to)} dies instead of ${name(o.id)}`;
    default: return ''; // bookkeeping nobody needs to read
  }
}

// The line for what becomes of the card.
export function leaveWords(l, name, points, where) {
  if (l.put && l.how === 'halt') return `${name} goes to ${where(l.put)}, and the attempt ends`;
  if (l.put) return `${name} goes to ${where(l.put)}`;
  return { pass: `They get past it. ${name} is discarded${points > 0 ? `, for ${points} points` : ''}${l.stop ? ', and they’re stopped' : ''}`, over: `${name} is discarded, and they carry on`, stay: `They can’t get past. ${name} stays here, and they’re stopped`, halt: `${name} is discarded${l.stop ? ', and they’re stopped' : ', and the attempt ends'}` }[l.how] || '';
}
