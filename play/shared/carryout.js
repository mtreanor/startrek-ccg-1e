// Carries out what a card's program came to, and keeps time: statuses that run out,
// cards that act at the start or end of a turn, and whatever has to be faced next.
// `kit` is what the engine lends it: placing cards, logging, and so on.
import { num } from './catalog.js';
import { spec } from './cards/index.js';
import { fxOf, gone, hasFx, idle, liveTeam, meetsText } from './live.js';
import { evaluate, leaveWords, opWords } from './guide.js';
import { spanBetween } from './rules.js';
import { exists, inside, placeOf, under, zone } from './zones.js';

const other = (seat) => 1 - seat;
const inPlay = (state, id) => Boolean(state.cards[id]) && inside(state.cards[id].z);

export function addFx(state, id, fx) {
  const card = state.cards[id];
  if (!card) return;
  state.fxn = (state.fxn || 0) + 1;
  (card.fx ||= []).push({ ...fx, i: state.fxn });
}
export function dropFx(state, id, f) {
  const card = state.cards[id];
  if (!card?.fx) return;
  card.fx = card.fx.filter((x) => x !== f && x.i !== f.i);
  if (!card.fx.length) delete card.fx;
  // Whoever was lent out goes back to their own side.
  if (f.k === 'control' && f.was !== undefined) {
    card.o = f.was;
    if (card.home === f.was) delete card.home;
  }
}
const sideFix = (state, kit, id) => { const c = state.cards[id], z = zone(c.z); if (['sp', 'pl'].includes(z.kind) && z.seat !== c.o) kit.place([id], `${z.kind}:${z.loc}:${c.o}`); };

// Starts walking someone through a card.
export function begin(state, gd) { (state.guides ||= []).push({ answers: [], ...gd }); }

// Dead or destroyed cards take things with them, and some cards care who died.
export function fallen(state, env, kit, ids, { by, struckBack, battle } = {}) {
  const dead = ids.filter((id) => state.cards[id]);
  state.fallen = dead;
  const run = (id, kind, more) => { const gd = { id, kind, seat: state.cards[id].o, answers: [], ...more }, out = evaluate(state, env.catalog, gd); if (!out.q) apply(state, env, kit, gd, out); };
  for (const id of dead) for (const k of [id, ...under(state, id)]) if (state.cards[k] && spec(env.catalog.get(state.cards[k].c))?.lost) run(k, 'lost', { by });
  if (battle) { const cards = dead.map((id) => env.catalog.get(state.cards[id].c)); for (const id of Object.keys(state.cards)) if (inPlay(state, id) && state.cards[id].up && spec(env.catalog.get(state.cards[id].c))?.fallen) run(id, 'fallen', { dead: cards, struckBack }); }
}

function apply(state, env, kit, gd, out, skip = []) {
  const { catalog } = env, done = [], name = (id) => kit.publicName(id), seats = state.seats.map((s) => s.name);
  const where = (z) => kit.where(z);
  out.ops.forEach((o, n) => {
    if (skip.includes(n)) return;
    const ids = (o.ids || []).filter((id) => state.cards[id]);
    if (o.ids && !ids.length) return;
    const line = opWords({ ...o, ...(o.ids && { ids }) }, name, seats, { where });
    switch (o.op) {
      case 'kill': { const live2 = ids.filter((id) => inPlay(state, id)); fallen(state, env, kit, live2, { by: gd.seat }); kit.putAway(live2.filter((id) => state.cards[id]), 'discard'); break; }
      case 'drop': case 'nullify':
        for (const id of ids) { state.guides = (state.guides || []).filter((x) => x === gd || x.id !== id); if (state.attempt?.cur === id) state.attempt.cur = null; if (o.op === 'drop' && inPlay(state, id) && spec(catalog.get(state.cards[id].c))?.lost) fallen(state, env, kit, [id], { by: gd.seat }); }
        kit.putAway(ids.filter((id) => state.cards[id]), 'discard'); break;
      case 'out': kit.putAway(ids, 'out'); break;
      case 'wreck': if (!inPlay(state, o.id)) return; kit.wreck(o.id, o.all); break;
      case 'damage': { const x = state.cards[o.id]; if (!x) return; if (x.dmg) kit.wreck(o.id); else x.dmg = true; break; }
      case 'fix': if (!state.cards[o.id]) return; delete state.cards[o.id].dmg; delete state.cards[o.id].dock; break;
      case 'stop': for (const id of ids) { state.cards[id].stop = true; if (o.t) addFx(state, id, { k: 'stop', by: catalog.get(state.cards[gd.id]?.c)?.name, t: o.t }); } break;
      case 'unstop': for (const id of ids) { delete state.cards[id].stop; for (const f of fxOf(state.cards[id]).filter((f) => ['stop', 'stun'].includes(f.k))) dropFx(state, id, f); } break;
      case 'fx': for (const id of ids) addFx(state, id, o.fx); break;
      case 'unfx': for (const id of ids) for (const f of fxOf(state.cards[id]).filter((f) => f.k === o.k)) dropFx(state, id, f); break;
      case 'unfxi': { const f = fxOf(state.cards[o.id]).find((x) => x.i === o.i); if (f) dropFx(state, o.id, f); break; }
      case 'renew': { const f = fxOf(state.cards[o.id]).find((x) => x.i === o.i); if (f) f.t = { ...f.t, n: o.n }; break; }
      case 'cure': for (const id of ids) for (const f of fxOf(state.cards[id]).filter((f) => o.by.includes(f.by))) dropFx(state, id, f); break;
      case 'score': state.score[o.seat] += o.by; break;
      case 'move': case 'hide': if (!exists(state, o.to)) return; kit.place(ids, o.to); for (const id of ids) { state.cards[id].up = o.op === 'hide' && o.to.startsWith('on:') ? false : !o.to.startsWith('seeds:'); } break;
      case 'fly': { const x = state.cards[o.id], a = placeOf(state, x.z); x.used = (x.used || 0) + spanBetween(state, catalog, a, o.to, x.o); kit.place([o.id], `sp:${o.to}:${x.o}`); break; }
      case 'draw': kit.place((state.zones[`deck:${o.seat}`] || []).slice(0, o.n), `hand:${o.seat}`, { append: true }); break;
      case 'hand': kit.putAway(ids, 'hand', { append: true }); break;
      case 'deck': kit.putAway(o.mix ? kit.shuffled(ids) : ids, 'deck', { index: o.where === 'top' ? 0 : -1 }); break;
      case 'shuffle': kit.reshuffle(`deck:${o.seat}`); break;
      case 'look': state.look[o.seat] = { z: o.z, n: o.n || 0, ...(o.order && { order: true }) }; if (o.z.startsWith('seeds:')) (state.today ||= {})[`scan:${zone(o.z).loc}`] = true; break;
      case 'show': for (const id of ids) state.cards[id].kn = true; state.last = ids; break;
      case 'captive': for (const id of ids) { kit.place([id], `table:${o.seat}`); state.cards[id].up = true; addFx(state, id, { k: 'captive', by: catalog.get(state.cards[gd.id]?.c)?.name, say: `held by ${seats[o.seat]}` }); } break;
      case 'control': for (const id of ids) { const x = state.cards[id]; if (x.o === o.seat) continue; const was = x.o; x.home ??= was; x.o = o.seat; addFx(state, id, { k: 'control', was, by: catalog.get(state.cards[gd.id]?.c)?.name, say: `used by ${seats[o.seat]}`, ...(o.t && { t: o.t }), ...(o.till && { till: true }) }); } for (const id of ids) sideFix(state, kit, id); break;
      case 'again': (state.again ||= [0, 0])[o.seat]++; break;
      case 'endTurn': state.wantEnd = true; break;
      case 'count': { const x = state.cards[o.id]; if (!x) return; x.n = Math.max(0, (x.n || 0) + o.by); if (!x.n) delete x.n; break; }
      case 'range': state.cards[o.id].used = o.used; break;
      case 'worth': state.cards[o.id].worth = o.n; break;
      case 'shut': state.cards[o.id].shut = { ...(state.cards[o.id].shut || {}), [o.seat]: true }; break;
      case 'shift': { const l = state.zones.line; l.splice(l.indexOf(o.id), 1); l.splice(l.indexOf(o.to) + 1, 0, o.id); break; }
      case 'forfeit': state.quit = o.seat; break;
      case 'replay': state.plays = Math.max(0, (state.plays || 0) - 1); state.step = 'play'; break;
      case 'flash': state.flash = { seat: gd.seat, grp: state.attempt?.grp, loc: state.attempt?.loc, left: o.n }; kit.clearFlash(); break;
      case 'more': if (state.flash) state.flash.left += o.n; break;
      case 'flashEnd': if (state.flash) state.flash.left = 0; { const q = (state.zones[`discard:${other(gd.seat)}`] || []).find((id) => catalog.get(state.cards[id].c).name === 'Q-Flash'); if (q && o.to) { kit.place([q], `seeds:${o.to}`); state.cards[q].up = false; } } break;
      case 'rebattle': kit.rebattle(); break;
      case 'bonus': if (state.battle) { state.battle.plus ||= [0, 0]; state.battle.plus[o.seat] += o.by; } break;
      case 'tell': { const prev = state.guides?.at(-2); if (!prev) return; if (o.how === 'double') prev.double = true; else if (o.how === 'spare') (prev.spare ||= []).push(o.id); else (prev.swap ||= {})[o.id] = o.to; break; }
      case 'quiet':
        if (o.today) { if (o.keep) (state.skip ||= [0, 0])[gd.seat]++; else (state.today ||= {})[o.today] = true; } else if (o.set) { if (state.cards[o.set]) state.cards[o.set][o.key] = o.v; } else if (o.owes !== undefined) state.owes = (state.owes || []).filter((x) => x.seat !== o.owes); else if (o.after) { if (state.flash) state.flash.after = true; } else if (o.key === 'stake') state.stake = { ...o.v, loc: state.attempt?.loc }; else state[o.key] = o.v;
        break;
      default: throw new Error(`no such consequence: ${o.op}`);
    }
    if (line) done.push(line);
  });
  return done;
}

// What a mission or a dilemma's points come to once it's been got past.
function leave(state, env, kit, gd, out, done) {
  const id = gd.id, card = state.cards[id], l = out.leave, c = catalog(env, card);
  if (!card) { if (gd.kind === 'face' && (l.how === 'stay' || l.how === 'halt')) endAttempt(state, kit, l.how === 'stay' || l.stop); return; }
  const at = state.attempt, points = c.type === 'Dilemma' ? num(c.points) : 0;
  if (l.put && !exists(state, l.put)) { delete l.put; l.how ||= 'over'; } // what it was going on has gone
  if (gd.kind === 'face') {
    const words = leaveWords(l, c.name, points, kit.where);
    if (words) done.push(words);
    if (l.put && exists(state, l.put)) { if (at?.cur === id) at.cur = null; kit.place([id], l.put); Object.assign(card, { up: !l.put.startsWith('seeds:') }); } else if (l.how === 'stay' && at) { at.cur = null; kit.place([id], `seeds:${at.loc}`); Object.assign(card, { up: false, kn: true }); } else if (card.z === 'stage' || at?.cur === id) {
      if (l.how === 'pass' && points > 0) { kit.putAway([id], 'bonus'); kit.place([id], `bonus:${gd.seat}`); state.score[gd.seat] += points; } else kit.putAway([id], 'discard');
      if (at?.cur === id) at.cur = null;
    }
    if (l.how === 'stay' || l.how === 'halt' || l.stop) endAttempt(state, kit, l.how === 'stay' || l.stop);
    // Pla-Net costs 5 points if the next dilemma stops, disables or freezes anyone.
    if (c.type === 'Dilemma' && state.today?.planet) { delete state.today.planet; if (l.how === 'stay' || l.stop || out.ops.some((o) => o.op === 'stop' || (o.op === 'fx' && ['stop', 'off', 'stasis'].includes(o.fx.k)))) { state.score[gd.seat] -= 5; done.push('Pla-Net: 5 points lost'); } }
    return;
  }
  if (gd.kind !== 'play') return;
  const s = spec(c) || {};
  if (l.put && exists(state, l.put)) { kit.place([id], l.put); card.up = true; done.push(`${c.name} stays at ${kit.where(l.put)}`); return; }
  if (s.now || (card.z === 'stage' && ['Interrupt', 'Doorway', 'Q card'].includes(c.type) && !(s.stays && out.on))) { if (inside(card.z)) kit.putAway([id], 'discard'); return; }
  if (card.z === 'stage') {
    const on = out.on && state.cards[out.on], to = on ? (on.z === 'line' ? `at:${out.on}` : `on:${out.on}`) : ['Event', 'Artifact', 'Interrupt'].includes(c.type) ? `table:${gd.seat}` : null;
    if (to) { kit.place([id], to); card.up = true; }
  }
}
const catalog = (env, card) => env.catalog.get(card?.c);
function endAttempt(state, kit, stop) { if (!state.attempt) return; if (stop) kit.stopGroup(state.attempt.grp); state.attempt = null; if (state.flash) state.flash.left = 0; }

// Agreed: do it, leaving out anything the player switched off.
export function carryOut(state, env, kit, skip = []) {
  const gd = state.guides.at(-1), out = evaluate(state, env.catalog, gd);
  if (out.q) throw new Error('There’s still a choice to make.');
  const c = catalog(env, state.cards[gd.id]), many = out.ops.length;
  const done = apply(state, env, kit, gd, out, skip);
  if (many && gd.kind === 'use') { const s = spec(c); if (s?.use.once === 'turn') (state.today ||= {})[`use:${gd.id}`] = true; if (s?.use.once === 'game' && state.cards[gd.id]) state.cards[gd.id].spent = true; }
  state.guides = state.guides.filter((x) => x !== gd);
  leave(state, env, kit, gd, out, done);
  const skipped = out.ops.filter((o, i) => skip.includes(i)).map((o) => opWords(o, kit.publicName, state.seats.map((s) => s.name), { where: kit.where })).filter(Boolean);
  if (done.length || out.notes.length) kit.say(gd.seat, `${c?.name}: ${[...out.notes.map((n) => n.replace(/[.]$/, '')), ...done].join('. ')}.`, { big: ['face', 'play', 'due'].includes(gd.kind), ...(skipped.length && { warn: [`Left out by hand: ${skipped.join('; ')}.`] }) });
}

// ---- Time passing ----
const whoTicks = (state, env, id, tick) => { const x = state.cards[id], h = zone(x.z).kind === 'on' ? state.cards[zone(x.z).id] : null; return tick.whose === 'host' ? h?.o ?? x.o : x.o; };
function ticking(state, env, when, seat) {
  const out = [];
  for (const id of Object.keys(state.cards)) {
    const x = state.cards[id];
    if (!x.up || x.mute || !inside(x.z) || x.z === 'stage' || x.z.startsWith('seeds:') || gone(x) || hasFx(x, 'closed')) continue;
    const t = spec(catalog(env, x))?.tick;
    if (!t || t.at !== when) continue;
    const who = whoTicks(state, env, id, t);
    if (when === 'start' || when === 'end') { if (t.whose === 'theirs' ? seat === who : t.whose !== 'any' && seat !== who) continue; }
    out.push({ id, kind: 'tick', seat: who, ...(t.auto && { auto: true }) });
  }
  return out;
}

// Counts down everything that ends now. Countdowns with a consequence are put to the players.
export function clock(state, env, kit, when, seat) {
  const queue = ticking(state, env, when, seat);
  for (const id of Object.keys(state.cards)) for (const f of [...fxOf(state.cards[id])]) {
    if (f.t?.w !== when || !(f.t.seat === null || f.t.seat === undefined || f.t.seat === seat)) continue;
    f.t = { ...f.t, n: f.t.n - 1 };
    if (f.t.n > 0) continue;
    if (f.k === 'timer' && f.then) queue.push({ id, kind: 'due', i: f.i, seat: whoTicks(state, env, id, { whose: 'host' }) });
    else { dropFx(state, id, f); if (f.k === 'control') sideFix(state, kit, id); if (f.k === 'timer') kit.say(null, `Time’s up on ${kit.publicName(id)}${f.say ? `: ${f.say}` : ''}.`, { big: true }); }
  }
  for (const gd of queue.reverse()) begin(state, gd);
}

// Statuses whose reason has gone: cured, source removed, mission solved, place reached.
function sweep(state, env, kit) {
  const meets = (req, z, o) => meetsText(req, liveTeam(state, env.catalog, (state.zones[z] || []).flatMap((id) => [id, ...under(state, id)]).filter((id) => state.cards[id].o === o && state.cards[id].up && !gone(state.cards[id])))).ok;
  const said = [];
  for (const id of Object.keys(state.cards)) {
    const x = state.cards[id];
    if (!x || !inside(x.z)) continue;
    const c = catalog(env, x), z = zone(x.z), host = z.kind === 'on' ? state.cards[z.id] : null, s = spec(c);
    const group = c?.type === 'Personnel' ? x.z : ['Ship', 'Facility'].includes(c?.type) ? `on:${id}` : host ? (catalog(env, host)?.type === 'Personnel' ? host.z : x.z) : null;
    if (s?.cure && host && group && x.up && !x.mute && meets(s.cure, group, host.o)) { kit.putAway([id], 'discard'); said.push(`${c.name} is cured and discarded`); continue; }
    for (const f of [...fxOf(x)]) {
      const src = f.from && state.cards[f.from], at = placeOf(state, x.z);
      let why = '';
      if (f.from && !(src && inside(src.z) && !src.mute)) why = ' ';
      else if (f.cure && group && meets(f.cure, group, c?.type === 'Personnel' || ['Ship', 'Facility'].includes(c?.type) ? x.o : host?.o)) why = 'cured';
      else if (f.home && z.kind === 'on' && (catalog(env, host)?.type === 'Facility' || (zone(host.z).kind === 'on' && catalog(env, state.cards[zone(host.z).id])?.type === 'Facility'))) why = 'cured at the outpost';
      else if (f.solved && state.cards[at]?.solved !== undefined) why = 'free again';
      else if (f.lost && state.cards[at]?.solved !== undefined) why = 'found';
      else if (f.till && x.stop) why = ' ';
      else if (f.fresh && Object.keys(state.cards).some((k) => k !== id && inPlay(state, k) && state.cards[k].up && !idle(state.cards[k]) && placeOf(state, state.cards[k].z) === at && meets(f.fresh, state.cards[k].z, state.cards[k].o))) why = 'released';
      else if (f.reach && at === f.reach && s?.reached) { begin(state, { id, kind: 'reached', seat: host?.o ?? x.o }); dropFx(state, id, f); return true; }
      else if (f.with && state.cards[f.with] && state.cards[f.with].z === x.z) { kit.putAway([id, f.with], 'discard'); said.push('Canar: the pair meet, and both are discarded'); break; }
      if (!why) continue;
      dropFx(state, id, f);
      if (f.k === 'control') sideFix(state, kit, id);
      if (f.drop) { kit.putAway([id], 'discard'); said.push(`${c.name} is ${why} and discarded`); break; }
      if (why !== ' ') said.push(`${c.name} is ${why}${f.by ? ` (${f.by})` : ''}`);
    }
  }
  if (said.length) kit.say(null, `${said.slice(0, 6).join('. ')}.`);
  return said.length > 0;
}

// Keeps going until a player has something to decide, or there's nothing left to do.
export function pump(state, env, kit) {
  state.guide = null;
  for (let n = 0; n < 300; n++) {
    const gd = state.guides?.at(-1);
    if (gd) {
      if (!state.cards[gd.id] || (gd.kind === 'tick' && !inside(state.cards[gd.id].z))) { state.guides.pop(); continue; }
      const out = evaluate(state, env.catalog, gd);
      const quiet = !out.q && !out.notes.length && out.ops.every((o) => o.op === 'quiet' || o.op === 'unfxi') && !out.leave.put;
      const auto = !out.q && !out.error && (gd.auto || ['helps', 'solves', 'scored', 'reached'].includes(gd.kind) || (quiet && gd.kind !== 'face'));
      if (auto) { carryOut(state, env, kit); continue; }
      state.guide = { id: gd.id, kind: gd.kind, seat: gd.seat, q: out.q, ops: out.ops, notes: out.notes, checks: out.checks, leave: out.leave, on: out.on || gd.on, asked: gd.answers.length > 0, rolled: Boolean(gd.rolled), ...(out.error && { error: true }) };
      return;
    }
    if (state.zones.stage.length && !state.flash) return;
    if (state.flash) {
      const f = state.flash, owner = other(f.seat), next = (state.zones[`qdeck:${owner}`] || [])[0];
      const alive = f.grp && (state.zones[f.grp] || []).some((id) => state.cards[id].o === f.seat && catalog(env, state.cards[id])?.type === 'Personnel' && !gone(state.cards[id]));
      if (f.left > 0 && next && alive) { f.left--; kit.place([next], 'stage'); state.cards[next].up = true; kit.say(f.seat, `${state.seats[f.seat].name} faces ${catalog(env, state.cards[next]).name}.`, { big: true }); begin(state, { id: next, kind: 'face', seat: f.seat }); continue; }
      state.flash = null;
      kit.say(null, 'The Q-Flash is over.');
      if (f.after) endAttempt(state, kit, true);
      continue;
    }
    if (state.stake && !state.attempt) { const k = state.stake; state.stake = null; state.score[k.seat] += k.by; kit.say(k.seat, `${state.seats[k.seat].name} loses ${-k.by} points: the attempt failed after Edo Probe.`); continue; }
    const was = state.tally || state.score; state.tally = [...state.score];
    for (const s of [0, 1]) if (state.score[s] > was[s]) for (const id of Object.keys(state.cards)) if (inPlay(state, id) && !state.cards[id].mute && (state.cards[id].up || state.cards[id].z === 'line') && spec(catalog(env, state.cards[id]))?.scored) begin(state, { id, kind: 'scored', seat: state.cards[id].o, scorer: s });
    if (state.guides?.length) continue;
    if (state.moved?.length) { const moved = state.moved; state.moved = null; for (const t of ticking(state, env, 'move')) begin(state, { ...t, moved }); continue; }
    if (sweep(state, env, kit)) continue;
    if (state.ending) { kit.finishTurn(); continue; }
    if (state.wantEnd) { state.wantEnd = false; if (!state.attempt && !state.battle) kit.endTurn(); continue; }
    return;
  }
}
export { ticking };
