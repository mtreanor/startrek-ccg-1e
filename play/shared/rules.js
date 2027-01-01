// The rules, as far as they can be read off the table. A move is judged three ways:
//   never  the table has no way to show it, or it would give away a hidden card
//   hard   no known card allows it, like people standing in open space. The player can still insist
//   rule   it breaks a rule that a card's text could lift. The player can say one does
// Everything here also runs in the browser, where hidden cards have no identity.
import { checkRequires, checkStaffing, has, num, skillsOf, teamOf } from './catalog.js';
import { spec } from './cards/index.js';
import { ent, fxOf, gone, hasFx, held, helpers, idle, live, sources } from './live.js';
import { inside, isPile, placeOf, under, zone } from './zones.js';

const list = (a) => (a.length > 3 ? `${a.slice(0, 2).join(', ')} and ${a.length - 2} more` : a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0] || '');
const SIDE_CARDS = ['Event', 'Interrupt', 'Dilemma', 'Artifact', 'Objective', 'Incident', 'Q card', 'Doorway'];

// ---- What a card is ----
export const isGear = (c) => c.type === 'Equipment' || (c.type === 'Artifact' && /use as equipment/i.test(c.text || ''));
// Played at any time, and not as the turn's one card. Some artifacts can be used either way.
export const isResponse = (c, where) => ['Interrupt', 'Doorway', 'Q card'].includes(c.type) || (c.type === 'Artifact' && where !== 'table' && /as an interrupt/i.test(c.text || ''));
export const hasPlanet = (m) => m.marks.some((x) => x.includes('Planet'));
export const hasSpace = (m) => m.marks.some((x) => x.includes('Space'));
const onPlanet = (c) => c.type === 'Facility' && !/outpost/i.test(c.name) && /planet/i.test(c.text || '');
const insertable = (c) => /insert/i.test(c.text || '') || /\bregion\b/i.test(c.lore || '');
const icons = (m) => [...String(m.attempt || '').matchAll(/\[([^\]]+)\]/g)].map((x) => x[1]);
const free = (affs) => !affs.length || affs.includes('Non-Aligned') || affs.includes('Neutral');

// Where a card's own text says it's played, or null if it just takes effect.
export function spots(c) {
  const line = String(c.text || '').split(/(?<=[.:])\s/).find((s) => /^(plays?|place|plant)\b/i.test(s.trim())) || '';
  const s = {
    table: /on table|on any player|beside any player/i.test(line), anyone: /any player/i.test(line),
    at: /\b(on|atop|at|between)\b.*\b(planet|missions?|locations?|cards)\b/i.test(line), planet: /planet/i.test(line),
    Ship: /\bon (?:[\w'’-]+ ){0,4}ships?\b/i.test(line), Facility: /on outpost/i.test(line),
    Personnel: /\bon (?:[\w'’-]+ ){0,6}(personnel|klingon|john doe)\b(?! mission)/i.test(line),
    Event: /atop one event/i.test(line), Doorway: /doorway card/i.test(line), Artifact: /iconian gateway/i.test(line),
  };
  if (s.Event || s.Doorway) s.at = false;
  return s.table || s.at || ['Ship', 'Facility', 'Personnel', 'Event', 'Doorway'].some((k) => s[k]) ? { ...s, line: line.trim() } : null;
}

// ---- Distance ----
export function spanOf(state, catalog, loc) {
  const c = catalog.get(state.cards[loc].c);
  if (c.span !== 'X') return num(c.span);
  if (c.name !== 'Space') return state.cards[loc].n || 0; // set X with the card's counter
  const line = state.zones.line, i = line.indexOf(loc);
  return 3 + [line[i - 1], line[i + 1]].filter((id) => id && catalog.get(state.cards[id].c).uni === 'Universal').length;
}

const onTable = (state, catalog, seat, name) => (state.zones[`table:${seat}`] || []).some((id) => state.cards[id].up && !state.cards[id].mute && !hasFx(state.cards[id], 'closed') && catalog.get(state.cards[id].c)?.name === name);

// What a ship uses going from one location to another: every span it reaches or
// passes, not counting where it starts. One card joins the two ends of the spaceline.
export function spanBetween(state, catalog, from, to, seat) {
  const line = state.zones.line, n = line.length;
  const a = line.indexOf(from), b = line.indexOf(to);
  if (a < 0 || b < 0 || a === b) return 0;
  const walk = (step) => { let total = 0; for (let i = (a + step + n) % n; ; i = (i + step + n) % n) { total += spanOf(state, catalog, line[i]); if (i === b) return total; } };
  const direct = walk(a < b ? 1 : -1);
  return seat !== undefined && onTable(state, catalog, seat, 'Where No One Has Gone Before') ? Math.min(direct, walk(a < b ? -1 : 1)) : direct;
}

// A damaged ship has RANGE 5 at most.
export const fullRange = (state, catalog, id) => { const r = num(live(state, catalog, id)?.range); return state.cards[id].dmg ? Math.min(5, r) : r; };
export const rangeLeft = (state, catalog, id) => fullRange(state, catalog, id) - (state.cards[id].used || 0);
// Two Wormholes being played carry a ship anywhere.
export const wormholes = (state, catalog) => (state.zones.stage || []).filter((id) => catalog.get(state.cards[id].c)?.name === 'Wormhole').length >= 2;

// ---- Who can work together ----
export function friends(state, catalog, seat, x, y) {
  if (free(x) || free(y) || x.some((a) => y.includes(a))) return true;
  return (state.zones[`table:${seat}`] || []).some((id) => {
    const m = state.cards[id].up && !state.cards[id].mute && /^Treaty: (.+)$/.exec(catalog.get(state.cards[id].c)?.name || '');
    const sides = m && m[1].split(/\s*\/\s*/);
    return sides && x.some((a) => sides.includes(a)) && y.some((a) => sides.includes(a));
  });
}

// Cards that count, as they are right now: not stopped, disabled, held captive and so on.
const active = (state, catalog, grp, seat) => { const from = sources(state, catalog); return (state.zones[grp] || []).flatMap((id) => [id, ...under(state, id)])
  .filter((id) => state.cards[id].o === seat && state.cards[id].up && !idle(state.cards[id])).map((id) => live(state, catalog, id, from)).filter((c) => c && !c.off); };
const people = (state, catalog, grp, seat, stopped = false) => { const from = sources(state, catalog); return (state.zones[grp] || []).filter((id) => state.cards[id].o === seat && state.cards[id].up && (stopped ? !gone(state.cards[id]) : !idle(state.cards[id]))).map((id) => live(state, catalog, id, from)).filter((c) => c?.type === 'Personnel' && !c.off); };

// ---- Moving cards ----
export function judge(state, seat, ids, to, catalog, { index } = {}) {
  const never = new Map(), hard = new Map(), rule = new Map();
  const note = (map, text, name) => { if (!map.has(text)) map.set(text, []); if (name) map.get(text).push(name); };
  const t = zone(to), def = (id) => catalog.get(state.cards[id]?.c);
  const play = state.phase === 'play', line = state.zones.line;
  // While a card is out in front of both players its text is being carried out, and
  // that can move, kill or return cards without anyone having to explain.
  const effect = play && (state.zones.stage || []).length > 0;
  const loc = placeOf(state, to), mission = loc && def(loc), host = t.kind === 'on' ? def(t.id) : null, hostCard = t.kind === 'on' ? state.cards[t.id] : null;
  let plays = state.plays || 0, others = state.others || 0;

  for (const id of ids) {
    const card = state.cards[id], c = def(id), f = zone(card.z);
    if (!c) { if (!effect || !(isPile(to) || ['seeds', 'stage'].includes(t.kind))) note(never, 'You don’t know what that card is.'); continue; }
    const cant = (text, name = c.name) => note(never, text, name);
    const no = (text, name = c.name) => note(hard, text, name);
    const ask = (text, name = c.name) => note(rule, text, name);
    const unless = (text, name = c.name) => { if (!effect) ask(text, name); }; // fine while a card is taking effect
    if (card.z === to && to !== 'line') { if (['deck', 'qdeck'].includes(f.kind) && !(state.look?.order && state.look.z === to)) unless('The order of a deck can’t be changed.', ''); continue; }
    const earned = c.type === 'Artifact' && !isGear(c) && ['pl', 'on'].includes(f.kind); // just won, and now it takes effect
    const person = c.type === 'Personnel', gear = isGear(c), ship = c.type === 'Ship', base = c.type === 'Facility' || c.type === 'Site';

    // Somewhere this kind of card could never be.
    if (!fits()) continue;
    if (isPile(to)) { putBack(); continue; }
    if (!play) { seeding(); continue; }
    if (f.kind === 'stage') { // it's being carried out, so its text decides
      const s = spec(c);
      if (s && c.type === 'Interrupt' && !s.stays && !s.face && ['at', 'on', 'table'].includes(t.kind) && !['Arbiter of Succession', 'Isabella', 'Particle Fountain', 'Escape Pod', 'Thine Own Self', 'Temporal Rift'].includes(c.name)) ask('is discarded once it’s taken effect. It doesn’t stay in play.');
      continue;
    }
    if (f.kind === 'seeds') ask('Cards under a mission stay there until someone attempts it.', '');
    else if (f.kind === 'hand') fromHand();
    else if (isPile(card.z)) unless(`Cards are played from your hand, not ${{ deck: 'your deck', discard: 'the discard pile', out: 'out of play', tent: 'Q’s Tent', qdeck: 'the Q-Continuum', bonus: 'your point area' }[f.kind]}.`, '');
    else onBoard();
    if (t.kind === 'seeds') unless('Cards are only put under missions while seeding.', '');

    function fits() {
      const before = never.size + hard.size;
      switch (t.kind) {
        case 'line': if (!['Mission', 'Time Location'].includes(c.type)) cant('Only missions go on the spaceline.', ''); break;
        case 'sp':
          if (person) no('People can’t be out in space. Put them aboard a ship or an outpost.', '');
          else if (gear) no('Equipment can’t be out in space. Put it aboard a ship or an outpost.', '');
          else if (!ship && !base) no(`${kind(c)} can’t be out in space on its own.`, '');
          else if (onPlanet(c)) no('belongs on a planet, not in space.');
          break;
        case 'pl':
          if (!hasPlanet(mission)) no(`${mission.name} is in space. There’s no planet there.`, '');
          else if (ship) ask('can’t land. Ships stay in orbit.');
          else if (base && !onPlanet(c)) no('is a space facility. It goes in orbit, and people beam down from it.');
          else if (!person && !gear && !base) no(`${kind(c)} can’t go among an Away Team. Put it on the mission or on a card.`, '');
          break;
        case 'at':
          if (/may be left at any/i.test(c.text || '')) { if (!hasSpace(mission)) no('is left at a space mission.'); } else if (!SIDE_CARDS.includes(c.type) || gear) no(person ? 'Put people on the planet, or aboard something.' : `${kind(c)} can’t go on a mission card.`, '');
          break;
        case 'table':
          if (person && inside(card.z)) unless('leaves the spaceline only if captured or taken away.');
          else if (!SIDE_CARDS.includes(c.type) || gear) no(person || ship || gear ? `${kind(c)} reports to an outpost, not the table.` : `${kind(c)} goes on the spaceline, not the table.`, '');
          break;
        case 'stage': if (!SIDE_CARDS.includes(c.type) || gear) no(`${kind(c)} isn’t played this way.`, ''); break;
        case 'seeds': if (['Mission', 'Time Location'].includes(c.type)) no('A mission can’t go under another mission.', ''); break;
        case 'on':
          if (!host) cant('You can’t put cards on a face-down card.', '');
          else if (hostCard.z === 'line') cant('Put it at the mission instead.', '');
          else if (person || gear) {
            if (['Ship', 'Facility', 'Site'].includes(host.type)) break;
            if (SIDE_CARDS.includes(host.type)) unless(`${host.name} doesn’t hold cards.`, ''); else no(`${kind(c)} can’t be put on ${host.name}.`, '');
          } else if (ship) {
            if (host.type === 'Ship') ask('can’t be carried aboard another ship.');
            else if (!['Facility', 'Site'].includes(host.type) || onPlanet(host)) no(`can’t dock at ${host.name}.`);
          } else if (!SIDE_CARDS.includes(c.type)) no(`${kind(c)} can’t be put on another card.`, '');
          break;
        default:
      }
      return never.size + hard.size === before;
    }

    function putBack() {
      if (['seed', 'mis'].includes(t.kind)) { cant(play ? 'Seeding is over.' : 'Once a card is seeded it stays. To change it, take it back first.', ''); return; }
      if (!play) { no(isPile(card.z) ? 'While seeding, cards go on the table, not into piles.' : 'Once a card is seeded it stays. To change it, take it back first.', ''); return; }
      if (t.kind === 'qdeck' && c.type !== 'Q card') { no('Only Q cards go in the Q-Continuum.', ''); return; }
      if (f.kind === 'stage') return;
      if (earned && (t.kind !== 'hand' || /in hand until/i.test(c.text || ''))) return;
      if (f.kind === 'line') { ask('Missions stay on the spaceline.', ''); return; }
      if (f.kind === 'seeds') { ask('Cards under a mission stay there until someone attempts it.', ''); return; }
      if (inside(card.z)) {
        if (t.kind === 'discard') unless('Nothing has discarded'); else unless(`Nothing has sent ${{ hand: 'back to hand', deck: 'back to the deck', out: 'out of play', bonus: 'to the point area', qdeck: 'away', tent: 'away' }[t.kind]}:`);
      } else if (f.kind === 'hand') unless(t.kind === 'discard' ? 'You don’t discard from your hand unless a card says to.' : 'Cards in your hand stay there until they’re played.', '');
      else if (f.kind === 'deck') unless('You draw one card, at the end of your turn.', '');
      else unless('Cards don’t come back from there unless a card says to.', '');
    }

    // ---- Seeding ----
    function seeding() {
      if (!['seed', 'mis'].includes(f.kind)) { if (isPile(card.z)) ask('Only seed cards are used before play begins.', ''); else ask('Once a card is seeded it stays. To change it, take it back first.', ''); return; }
      if (!(state.fast && state.phase !== 'mission')) {
        if (state.turn !== seat) { no('It’s your opponent’s turn to seed.', ''); return; }
        if (ids.length > 1) { no('You seed one card at a time.', ''); return; }
      }
      if (state.phase === 'mission') {
        if (c.type !== 'Mission') { no('Only missions are seeded now.', ''); return; }
        if (to !== 'line') { no('Missions go on the spaceline.', ''); return; }
        if (state.zones[card.z][0] !== id) no('Missions are seeded in the order they were shuffled. Play the first one.', '');
        auDoor();
        const twin = !c.uni && line.some((k) => def(k)?.name === c.name); // shares the one that's there
        if (index > 0 && index < line.length && !insertable(c) && !twin) no('goes on either end of the spaceline.');
        return;
      }
      if (c.type === 'Mission') { no('All the missions are down.', ''); return; }
      auDoor();
      const need = { doorway: ['Doorway'], dilemma: ['Dilemma', 'Artifact'], facility: ['Facility', 'Site'] }[state.phase];
      const flash = c.name === 'Q-Flash' && t.kind === 'seeds';
      if (['Doorway', 'Dilemma', 'Artifact', 'Facility', 'Site'].includes(c.type) ? !need.includes(c.type) && !(flash && state.phase === 'dilemma') : !/seed/i.test(c.text || '') && t.kind !== 'seeds') {
        const when = { Doorway: 'in the doorway phase', Dilemma: 'in the dilemma phase', Artifact: 'in the dilemma phase', Facility: 'in the facility phase', Site: 'in the facility phase' }[c.type];
        ask(when ? `${kind(c)} is seeded ${when}.` : `${kind(c)} isn’t a card you seed.`, '');
      }
      if (t.kind === 'seeds') {
        if (state.phase !== 'dilemma' && need.includes('Doorway') === false && !['Dilemma', 'Artifact'].includes(c.type)) ask('Cards go under missions in the dilemma phase.', '');
        const bad = misseed(c, mission, (state.zones[to] || []).filter((k) => state.cards[k].o === seat).map(def).filter(Boolean));
        if (bad) ask(`${bad} It would be a mis-seed, out of play when it’s found.`, '');
        return;
      }
      if (['Dilemma', 'Artifact'].includes(c.type)) { no(`${kind(c)} is seeded under a mission.`, ''); return; }
      if (c.type === 'Doorway' && !/during the seed phase/i.test(c.text || '')) ask('can’t be seeded. Play it from your deck.');
      if (c.type === 'Doorway' && t.kind !== 'table') no('goes on your side of the table.');
      if (t.kind === 'table' && t.seat !== seat) no('That’s your opponent’s side of the table.', '');
      if (c.type === 'Facility') {
        sideOf();
        if (/^build/i.test((c.text || '').trim())) ask('is built during play, not seeded.');
        site();
        if (Object.entries(state.cards).some(([k, x]) => k !== id && x.o === seat && inside(x.z) && zone(x.z).kind !== 'seeds' && def(k)?.name === c.name)) ask('You can seed only one', c.name);
      }
    }

    // A place for a facility, seeded or built.
    function site() {
      if (/no outposts/i.test(mission?.text || '')) no(`${mission.name} says no outposts or stations.`, '');
      if (!play && /homeworld/i.test(mission?.lore || '')) ask(`${mission.name} is at a homeworld, where outposts can’t be seeded.`, '');
      if (c.aff[0] === 'Neutral' && /space location/i.test(c.text || '')) { if (!hasSpace(mission)) ask('goes at a space mission.'); }
      else if (/outpost/i.test(c.name) && !c.aff.some((a) => icons(mission).includes(a))) ask(`${mission.name} has no ${c.aff.join(' or ')} icon, so that outpost can’t go there.`, '');
      if (Object.entries(state.cards).some(([k, x]) => k !== id && x.o === seat && def(k)?.type === 'Facility' && inside(x.z) && placeOf(state, x.z) === loc && zone(x.z).kind !== 'seeds')) ask('You already have a facility at that location.', '');
    }

    function sideOf() { if (['sp', 'pl'].includes(t.kind) && t.seat !== card.o) unless('goes on its owner’s side of the spaceline.'); }

    function auDoor() {
      if (has(c, 'Alternate Universe') && c.name !== 'Alternate Universe Door' && !['Alternate Universe Door', 'Space-Time Portal'].some((n) => onTable(state, catalog, seat, n))) ask('has the Alternate Universe icon, and you have no open Alternate Universe Door.');
    }

    // ---- Playing a card ----
    function fromHand() {
      if (c.type === 'Mission') { no('Missions are seeded, not played.', ''); return; }
      if (c.type === 'Dilemma' && t.kind !== 'stage') { ask('Dilemmas are seeded, not played.', ''); return; }
      auDoor();
      if (c.type === 'Doorway' && state.turn !== seat) ask('You can play a doorway only on your own turn.', '');
      const s1 = spec(c);
      if (c.type === 'Interrupt') for (const x of sources(state, catalog)) { const why = x.spec.stops?.interrupt?.(x, c); if (why) ask(`${x.c.name}: ${why}`, ''); }
      if (state.free === seat && (person || c.type === 'Equipment') && ['pl', 'on'].includes(t.kind)) return; // “Devidian Door!”
      if (!isResponse(c, t.kind)) {
        if (state.turn !== seat) ask('It isn’t your turn.', '');
        else {
          if (state.attempt) ask('Finish the mission attempt first.', '');
          if (state.battle) ask('Finish the battle first.', '');
          if (state.step !== 'play') ask('You play a card before giving orders, not after.', '');
          const reports = person || ship || c.type === 'Equipment';
          const alert = reports && others === 0 && onTable(state, catalog, seat, 'Red Alert!');
          if (plays >= 1 && !alert) ask('You can play only one card each turn.', '');
          plays++; if (!reports) others++;
        }
      }
      if (person || ship || c.type === 'Equipment') { reporting(); return; }
      if (base) {
        sideOf(); site();
        const m = /where an? (\w+) ENGINEER is present/i.exec(c.text || ''), any = /any ENGINEER is present/i.test(c.text || '');
        if ((m || any) && !Object.values(state.cards).some((x) => x.o === seat && x.up && inside(x.z) && placeOf(state, x.z) === loc && (skillsOf(catalog.get(x.c) || {}).get('ENGINEER') || 0) >= 1 && (any || catalog.get(x.c).aff.includes(m[1])))) ask(`needs ${any ? 'an' : `a ${m[1]}`} ENGINEER there to build it.`);
        if (/you completed/i.test(c.text || '') && state.cards[loc]?.solved !== seat) ask('is built at a planet mission you’ve completed.');
        return;
      }
      if (t.kind === 'stage') return;
      // Interrupts and the like are played in the middle; only what they're aimed at matters.
      if (c.type === 'Interrupt' || (isResponse(c, t.kind) && !(c.type === 'Doorway' && ['table', 'at'].includes(t.kind)))) {
        if (s1) no(s1.on ? `${c.name} is played on ${s1.onText}.` : `${c.name} isn’t played on anything. Play it in the middle of the table.`, '');
        else if (!spots(c)) no(`${c.name} takes effect at once. Play it in the middle of the table.`, '');
        return;
      }
      if (c.type === 'Doorway' && !s1?.on) { if (t.kind !== 'table') ask('goes on your side of the table.'); return; }
      if (s1?.on && ['at', 'on'].includes(t.kind)) { if (!aimable(t.id)) ask(`is played on ${s1.onText}.`); return; }
      if (s1?.on && t.kind === 'table') { ask(`is played on ${s1.onText}.`); return; }
      const s = spots(c);
      if (t.kind === 'table') {
        if (s && !s.table) ask(`${c.name}: “${s.line}”`, '');
        else if (t.seat !== seat && !s?.anyone) ask('goes on your own side of the table.');
      } else if (t.kind === 'at' ? !s?.at : t.kind === 'on' ? !s?.[host.type] : false) ask(s ? `${c.name}: “${s.line}”` : `${c.name} takes effect at once. Play it in the middle of the table.`, '');
      else if (t.kind === 'at' && s.planet && !hasPlanet(mission)) ask('is played on a planet.');
    }

    function aimable(k) { const x = state.cards[k]; if (!x || x.c === undefined) return false; try { return Boolean(s1On(c)(ent(state, catalog, k, live(state, catalog, k)), { ...helpers(state, catalog), seat })); } catch { return false; } }

    function reporting() {
      const sp = spec(c);
      if (sp?.anywhere && ['sp', 'on'].includes(t.kind)) return;
      if (sp?.atEnd && t.kind === 'sp' && [line[0], line.at(-1)].includes(loc)) return;
      if (sp?.atPlace && t.kind === 'sp' && mission?.name === sp.atPlace) return;
      if ((skillsOf(c).get('Empathy') || 0) > 0 && ['pl', 'on'].includes(t.kind) && (state.zones[to] || []).some((k) => state.cards[k].o === seat && state.cards[k].up && def(k)?.name === 'Mr. Homn')) return;
      if (!c.uni && c.type !== 'Equipment' && Object.entries(state.cards).some(([k, x]) => k !== id && x.o === seat && x.up && inside(x.z) && def(k)?.name === c.name)) ask('You already have one in play, and there’s only one', c.name);
      if (!host || host.type !== 'Facility') { ask(ship ? 'A ship reports by docking at one of your outposts.' : `${person ? 'Personnel' : 'Equipment'} reports to one of your outposts.`, ''); return; }
      if (hostCard.o !== seat) { ask('You can’t use your opponent’s outpost.', ''); return; }
      if (!friends(state, catalog, seat, c.aff, host.aff)) ask(`can’t report to a ${host.name}.`);
    }

    // ---- Giving orders ----
    function onBoard() {
      if (c.type === 'Mission') { if (to === 'line') unless('Missions stay where they were placed.', ''); return; }
      if (card.o !== seat) { unless('That’s your opponent’s card.', ''); return; }
      if (base) { unless('stays where it was built.'); return; }
      if (earned) return;
      if (!person && !gear && !ship) { unless('stays where it was played.'); return; }
      if (f.kind === 'table') { unless('is off the spaceline until a card brings it back.'); return; }
      sideOf();
      if (state.attempt && !effect) ask('Finish the mission attempt first. It’s all one action.', '');
      if (state.battle) ask('Finish the battle first.', '');
      if (state.turn !== seat && !hasFx(card, 'control')) unless('It isn’t your turn.', '');
      const from = placeOf(state, card.z), held0 = f.kind === 'on' ? state.cards[f.id] : null;
      const pod = fxOf(card).some((x) => x.pod);
      if (!pod && (card.stop || (held0?.stop && held0.o === seat))) unless('is stopped, and can’t move this turn.');
      else if (!pod && idle(card)) unless(`is ${STATE_WORDS[fxOf(card).find((x) => STATE_WORDS[x.k])?.k] || 'stopped'}, and can’t move.`);
      if (from && loc) {
        const i = line.indexOf(from), j = line.indexOf(loc), lo = Math.min(i, j), hi = Math.max(i, j), beam = !ship;
        const surface = f.kind === 'pl' || t.kind === 'pl', mate = (z) => z.kind === 'on' && def(z.id)?.type === 'Ship';
        const m = { id, c, type: c.type, how: beam ? 'beam' : 'fly', from: card.z, to, fromLoc: from, toLoc: loc, seat, n: ids.filter((k) => def(k)?.type === 'Personnel').length, down: t.kind === 'pl', surface, shipToShip: mate(f) && mate(t), path: line.slice(lo + 1, hi), crosses: (k) => { const q = line.indexOf(k); return q >= lo && q < hi; } };
        const pass = fxOf(card).some((x) => x.pass === 'Q-Net');
        if (beam || from !== loc) for (const why of held(state, catalog, m)) if (!(pass && why.startsWith('Q-Net'))) unless(why, '');
        if (beam && [f, t].some((z) => z.kind === 'on' && hasFx(state.cards[z.id], 'cloak'))) unless('Nobody can beam to or from a cloaked ship.', '');
      }
      if (ship) { flying(from); return; }
      if (t.kind === 'table') return;
      if (from !== loc) unless('can only go somewhere else aboard a ship.');
      if (host && ['Ship', 'Facility'].includes(host.type)) {
        if (hostCard.o !== seat) unless('You can’t beam through your opponent’s shields.', '');
        else if (person) {
          if (!friends(state, catalog, seat, c.aff, host.aff)) ask(`can’t go aboard ${host.name} without a treaty.`);
          const odd = people(state, catalog, to, seat, true).find((p) => !friends(state, catalog, seat, c.aff, p.aff));
          if (odd) ask(`can’t work with ${odd.name} without a treaty.`);
        }
      }
      const fromHost = held0 && def(f.id);
      if (fromHost && ['Ship', 'Facility'].includes(fromHost.type) && held0.o !== seat) unless('You can’t beam through your opponent’s shields.', '');
      if (t.kind === 'pl' && has(c, 'Hologram') && !onTable(state, catalog, seat, 'Holo-Projectors')) ask('is a hologram, and can’t join an Away Team without Holo-Projectors.');
    }

    function flying(from) {
      if (ids.filter((k) => def(k)?.type === 'Ship').length > 1) ask('Ships move one at a time.', '');
      const aboard = (state.zones[`on:${id}`] || []).filter((p) => state.cards[p].o === card.o && !idle(state.cards[p])).map((p) => live(state, catalog, p)).filter((p) => p && !p.off);
      const staff = checkStaffing(c, aboard);
      if (!staff.ok) unless(`can’t move: ${staff.why}.`);
      if (host?.type === 'Facility') {
        if (hostCard.o !== seat) ask('You can’t dock at your opponent’s outpost.', '');
        else if (!friends(state, catalog, seat, c.aff, host.aff)) ask(`can’t dock at a ${host.name} without a treaty.`);
      }
      const span = spanBetween(state, catalog, from, loc, seat), left = rangeLeft(state, catalog, id);
      if (span > left && !wormholes(state, catalog)) unless(`That’s ${span} away, and it has RANGE ${Math.max(0, left)} left:`);
    }
  }
  // "is stopped…" said of five people becomes one line.
  const words = (map) => [...map].map(([text, names]) => {
    const who = list([...new Set(names)]);
    if (!who) return text;
    if (/^Nothing has sent/.test(text)) return `${text.replace(/:$/, '')}: ${who}.`;
    if (/^Nothing has|^You can seed only one|only one$/.test(text)) return `${text} ${who}.`;
    if (/:$/.test(text)) return `${text.slice(0, -1)} (${who}).`;
    const many = new Set(names).size > 1;
    return `${who} ${many ? text.replace(/^is /, 'are ').replace(/^has /, 'have ').replace(/^goes /, 'go ').replace(/^stays /, 'stay ') : text}`;
  });
  return { never: words(never), hard: words(hard), rule: words(rule) };
}

const STATE_WORDS = { stun: 'stunned', off: 'disabled', stasis: 'in stasis', captive: 'a captive', away: 'away', stop: 'stopped' };
const s1On = (c) => spec(c).on;

const kind = (c) => ({ Personnel: 'Personnel', Equipment: 'Equipment', Ship: 'A ship', Facility: 'An outpost', Event: 'An event', Interrupt: 'An interrupt', Artifact: isGear(c) ? 'Equipment' : 'An artifact', 'Q card': 'A Q card' }[c.type] || `A ${c.type.toLowerCase()}`);

export const clean = ({ never, hard = [], rule }) => !never.length && !hard.length && !rule.length;

// Why a card under this mission is a mis-seed, or ''. `mine` are its owner's others there.
export function misseed(c, mission, mine = []) {
  if (mine.some((x) => x.name === c.name)) return `There can be only one ${c.name} from each player under a mission.`;
  if (c.name === 'Q-Flash') return '';
  const cryo = mine.some((x) => x.name === 'Cryosatellite');
  if (c.type === 'Personnel' && cryo) return '';
  if (c.type === 'Artifact') {
    if (c.name !== 'Cryosatellite' && !cryo && !hasPlanet(mission)) return 'Artifacts are seeded at planet missions.';
    if (c.name === 'Cryosatellite' && !hasSpace(mission)) return 'Cryosatellite is seeded at a space mission.';
    return mine.filter((x) => x.type === 'Artifact').length && !cryo && c.name !== 'Cryosatellite' ? 'You can seed only one artifact at a mission.' : '';
  }
  if (c.type !== 'Dilemma') return `${kind(c)} isn’t seeded under a mission.`;
  const planet = c.marks.some((m) => m.includes('Planet')), space = c.marks.some((m) => m.includes('Space'));
  if ((planet || space) && !(planet && hasPlanet(mission)) && !(space && hasSpace(mission))) return `That’s a ${planet ? 'planet' : 'space'} dilemma, and ${mission.name} is a ${planet ? 'space' : 'planet'} mission.`;
  return '';
}

// Points needed to win: 100, or more while Q's Planet is unsolved.
export const goal = (state, catalog) => 100 + (state.zones.line.some((id) => state.cards[id].solved === undefined && catalog.get(state.cards[id].c)?.name === "Q's Planet") ? 40 : 0);

// Can this player take back a card they seeded? Returns the phase it was seeded in, or why not.
// Only what they already know is used: their own cards, and how many lie at a mission.
export function unseedable(state, seat, id, catalog) {
  const card = state.cards[id], c = catalog.get(card?.c);
  if (!['doorway', 'mission', 'dilemma', 'facility'].includes(state.phase)) return { why: 'The game has begun, so seeded cards stay where they are.' };
  if (!card || card.o !== seat || !c) return { why: 'You can only take back your own cards.' };
  if (isPile(card.z)) return { why: 'That card hasn’t been seeded.' };
  const phase = c.type === 'Mission' ? 'mission' : zone(card.z).kind === 'seeds' ? 'dilemma' : ['Facility', 'Site'].includes(c.type) ? 'facility' : 'doorway';
  if (card.z === 'line' && Object.keys(state.zones).some((z) => placeOf(state, z) === id && state.zones[z].length)) return { why: `There are cards at ${c.name}. They have to be taken back first.` };
  if (under(state, id).length) return { why: `Take back what’s on ${c.name} first.` };
  return { phase };
}

// ---- Attempting and solving missions ----
function groupOf(state, catalog, seat, grp) {
  const g = zone(grp), loc = placeOf(state, grp);
  return { g, loc, mission: loc && catalog.get(state.cards[loc].c), ship: g.kind === 'on' ? catalog.get(state.cards[g.id]?.c) : null, team: teamOf(active(state, catalog, grp, seat)) };
}

// Does anyone there have one of the mission's icons?
function welcome(state, catalog, seat, loc, mission, team) {
  const want = icons(mission);
  for (const id of state.zones[`at:${loc}`] || []) {
    const m = state.cards[id].o === seat && /^Espionage: (\w+) on/.exec(catalog.get(state.cards[id].c)?.name || '');
    if (m) want.push(m[1]);
  }
  if (!want.length) return /any away team/i.test(mission.attempt || '') ? '' : 'Nobody can attempt that mission: it has no affiliation icons.';
  return want.some((a) => team.aff.has(a)) ? '' : `${mission.name} needs someone ${want.length > 1 ? `${want.slice(0, -1).join(', ')} or ${want.at(-1)}` : want[0]}.`;
}

export function judgeAttempt(state, seat, grp, catalog) {
  const never = [], hard = [], rule = [];
  const { g, loc, mission, ship, team } = groupOf(state, catalog, seat, grp);
  if (!loc || !['pl', 'on'].includes(g.kind)) never.push('Choose an Away Team or a ship’s crew.');
  else if (state.cards[loc].solved !== undefined) never.push('That mission has already been solved.');
  else if (g.kind === 'on' && ship?.type !== 'Ship') never.push('Missions are attempted from a ship or a planet, not an outpost.');
  else if (g.kind === 'pl' ? g.seat !== seat : state.cards[g.id].o !== seat) never.push('Those aren’t your personnel.');
  else if (!team.count) never.push('There’s nobody there who can attempt it. Stopped personnel can’t.');
  if (never.length) return { never, rule };
  if (state.turn !== seat) rule.push('It isn’t your turn.');
  if (state.battle) rule.push('Finish the battle first.');
  for (const s of sources(state, catalog)) { const why = s.spec.stops?.attempt?.(s, loc, helpers(state, catalog)); if (why) rule.push(`${s.c.name}: ${why}`); }
  if (state.cards[loc].shut?.[seat]) rule.push('You have to try a different mission before this one again.');
  if (g.kind === 'on' && fxOf(state.cards[g.id]).some((f) => f.k === 'orders')) rule.push(`${ship.name} is under orders.`);
  if (g.kind === 'pl' && !hasPlanet(mission)) hard.push(`${mission.name} is a space mission. A ship’s crew attempts it.`);
  if (g.kind === 'on') {
    if (!hasSpace(mission)) hard.push(`${mission.name} is a planet mission. Beam an Away Team down first.`);
    else {
      if (zone(state.cards[g.id].z).kind === 'on') hard.push('A docked ship can’t attempt a mission. Undock it first.');
      if (state.cards[g.id].stop) rule.push(`${ship.name} is stopped.`);
      if (!free(ship.aff) && !team.people.some((p) => p.aff.some((a) => ship.aff.includes(a)))) rule.push(`Nobody aboard matches ${ship.name}’s affiliation.`);
    }
  }
  const why = welcome(state, catalog, seat, loc, mission, team);
  if (why) rule.push(why);
  return { never, hard, rule };
}

// Going on to the next card under the mission.
export function judgeReveal(state, catalog) {
  const at = state.attempt, never = [], rule = [], { loc, mission, team } = groupOf(state, catalog, at.seat, at.grp);
  if (!team.count) never.push('There’s nobody left to go on. End the attempt.');
  else { const why = welcome(state, catalog, at.seat, loc, mission, team); if (why) rule.push(`${why} Without them the attempt is over.`); }
  return { never, rule };
}

// Once begun, an attempt goes on until the team is stopped or gone, or there's nothing left to face.
export function judgeEnd(state, catalog) {
  const at = state.attempt, rule = [], { loc, mission, team } = groupOf(state, catalog, at.seat, at.grp);
  if (at.cur) rule.push('Deal with the card that’s showing first.');
  else if ((state.zones[`seeds:${loc}`] || []).some((id) => !state.cards[id].up) && team.count && !welcome(state, catalog, at.seat, loc, mission, team)) rule.push('Once begun, a mission attempt can’t be given up while there are cards to face.');
  return { never: [], rule };
}

export function judgeSolve(state, seat, catalog) {
  const at = state.attempt, never = [], hard = [], rule = [];
  const { loc, mission, team } = groupOf(state, catalog, at.seat, at.grp);
  if ((state.zones[`seeds:${loc}`] || []).some((id) => !state.cards[id].up)) hard.push('There are still cards to face here.');
  if (!team.count) never.push('There’s nobody left to solve it.');
  if (never.length) return { never, rule };
  if (state.cards[loc].foul?.includes(at.seat)) rule.push('You mis-seeded a card here, so you can’t solve this mission.');
  const why = welcome(state, catalog, at.seat, loc, mission, team);
  if (why) rule.push(why);
  const ways = checkRequires(mission.requires, team);
  if (ways.length && !ways.some((alt) => alt.every((x) => x.ok !== false))) rule.push(`They don’t meet the requirements: ${mission.requires}. That counts Equipment and everything else in play.`);
  return { never, hard, rule };
}

// Is this force allowed to start a fight with that one?
function restricted(ours, theirs) {
  if (ours.includes('Federation')) return 'The Federation can’t start a battle.';
  const same = ours.find((a) => !['Klingon', 'Non-Aligned', 'Neutral'].includes(a) && theirs.includes(a));
  return same ? `${same} forces can’t attack other ${same}s.` : '';
}
// Wartime Conditions: the Federation may fight whoever attacked it.
const wartime = (state, catalog, seat, theirs) => onTable(state, catalog, seat, 'Wartime Conditions') && (state.foes?.[seat] || []).some((a) => theirs.includes(a));
const leads = (c) => c.classification === 'OFFICER' || ['OFFICER', 'Leadership'].some((s) => (skillsOf(c).get(s) || 0) > 0);

// The ship or facility can use its WEAPONS, or the reason it can't.
export function canFire(state, catalog, id, attacking) {
  const card = state.cards[id], c = live(state, catalog, id), crew = people(state, catalog, `on:${id}`, card.o, !attacking);
  if (hasFx(card, 'cloak')) return `${c.name} is cloaked, so it can’t fire.`;
  if (gone(card)) return `${c.name} can’t act.`;
  if (zone(card.z).kind === 'on') return `${c.name} is docked, so it can’t fire.`;
  if (attacking && card.stop) return `${c.name} is stopped.`;
  if (num(c.weapons) <= 0) return `${c.name} has no WEAPONS.`;
  if (!free(c.aff) ? !crew.some((p) => p.aff.some((a) => c.aff.includes(a))) : !crew.length) return `${c.name} has nobody aboard who can fire.`;
  return '';
}

export function judgeBattle(state, seat, a, catalog) {
  const never = [], rule = [];
  const def = (id) => catalog.get(state.cards[id]?.c);
  const counter = (loc) => state.counter?.seat === seat && state.counter.loc === loc;
  if (state.turn !== seat) rule.push('You can start a battle only on your own turn.');
  if (state.attempt) rule.push('Finish the mission attempt first.');
  const where = a.kind === 'ship' ? placeOf(state, state.cards[a.target].z) : placeOf(state, a.a), patriot = state.today?.patriot;
  for (const s of sources(state, catalog)) { const why = s.spec.stops?.attack?.(s, where, helpers(state, catalog)); if (why) rule.push(why); }
  if (a.kind === 'ship') {
    const loc = where;
    for (const f of fxOf(state.cards[a.target])) { if (f.k === 'safe' && f.hide) rule.push(`${f.by}: it can’t be attacked this turn.`); if (f.k === 'safe' && f.from1 && a.ids.includes(f.from1)) rule.push(`${f.by}: those two can’t battle this turn.`); if (f.k === 'cloak') rule.push('It’s cloaked, so it can’t be attacked.'); }
    if (state.cards[a.target].o === seat) rule.push('That’s your own.');
    if (!['Ship', 'Facility'].includes(def(a.target)?.type) && def(a.target)?.name !== 'Borg Ship') never.push('Ships can fire only at ships and facilities.');
    const theirs = [...(def(a.target)?.aff || []), ...people(state, catalog, `on:${a.target}`, state.cards[a.target].o, true).flatMap((p) => p.aff)];
    for (const id of a.ids) {
      const c = def(id), crew = people(state, catalog, `on:${id}`, seat);
      if (state.cards[id].o !== seat) never.push('That isn’t your ship.');
      if (placeOf(state, state.cards[id].z) !== loc) { never.push(`${c.name} isn’t at the same location.`); continue; }
      const why = canFire(state, catalog, id, true);
      if (why) { rule.push(why); continue; }
      if (counter(loc) || patriot || state.today?.[`attack:${id}`]) continue;
      if (!crew.some(leads)) rule.push(`${c.name} needs a leader aboard to attack: an OFFICER, or someone with Leadership.`);
      const bar = restricted([...c.aff, ...crew.flatMap((p) => p.aff)], theirs);
      if (bar && !(crew.some((p) => p.aff.includes('Federation')) && wartime(state, catalog, seat, theirs))) rule.push(bar);
    }
  } else {
    const A = zone(a.a), B = zone(a.b), loc = placeOf(state, a.a);
    const ours = people(state, catalog, a.a, seat), theirs = people(state, catalog, a.b, 1 - seat, true);
    if (!ours.length || !theirs.length) never.push('Both sides need personnel there, and yours can’t be stopped.');
    else if (!(A.kind === 'pl' && B.kind === 'pl' && loc === placeOf(state, a.b)) && a.a !== a.b) never.push('They have to be in the same place: on the same planet, or aboard the same ship.');
    else if (!counter(loc) && !patriot && !state.today?.[`fight:${loc}`]) {
      if (!ours.some(leads)) rule.push('Your side needs a leader to attack: an OFFICER, or someone with Leadership.');
      const bar = restricted(ours.flatMap((p) => p.aff), theirs.flatMap((p) => p.aff));
      if (bar) rule.push(bar);
    }
  }
  return { never: [...new Set(never)], rule: [...new Set(rule)] };
}
