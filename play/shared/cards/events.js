// Events and equipment.
//   on(e, h)   what it can be played on. Without it, the card goes on the table or takes effect at once
//   play(g)    what happens when it's played (g.on is what it was played on)
//   mod        how it changes cards for as long as it's in play; `stack` if copies add up
//   hold       why a card can't make a move while it's in play
//   stops      other things it forbids: attempt, interrupt, attack, solve
//   tick       something at the start or end of turns
//   use        something a player can choose to do with it
import { captains, isQ, klingon, skill, soong, unique } from './facts.js';

const ship = (e) => e.c.type === 'Ship' && e.k !== 'seeds', person = (e) => e.c.type === 'Personnel' && e.k !== 'seeds', planet = (e) => e.c.type === 'Mission' && e.planet, mission = (e) => e.c.type === 'Mission';
const mine = (f) => (e, h) => f(e, h) && e.o === h.seat, icon = (a) => (e) => mission(e) && String(e.c.attempt || '').includes(`[${a}]`);
const myShips = (s, t) => t.c.type === 'Ship' && t.o === s.o;
const aboardWith = (h, id, name) => h.people(`on:${id}`).filter((c) => skill(c, name) > 0 || c.classification === name).length;
const spy = (a) => ({ on: icon(a), onText: `a ${a} mission` });
const gear = (affs, change, stack = true) => ({ stack, mod: (s, t) => t.c.type === 'Personnel' && t.z === s.z && t.o === s.o && (!affs || t.c.aff.some((a) => affs.includes(a))) && change });
const kit = (from, gives) => ({ mod: (s, t) => t.c.type === 'Personnel' && t.z === s.z && t.o === s.o && t.c.classification === from && { add: [[gives]] } });
const treaty = {};

export const EVENTS = {
  'Alien Probe': { play: (g) => { if (g.anywhere('Heisenberg Compensators')) { g.say('Heisenberg Compensators nullifies it.'); g.drop([g.id]); } else g.say('Both hands are face up while this is in play.'); } },
  'Anti-Time Anomaly': { play: (g) => { g.say('Kills everyone in play at the end of your third full turn.'); g.fx([g.id], { k: 'timer', t: g.end(g.seat, 3), then: 'everyone' }); } },
  'Atmospheric Ionization': { on: planet, onText: 'a planet', hold: (s, m, h) => m.how === 'beam' && m.type === 'Personnel' && s.loc === m.toLoc && !h.table(m.seat, 'Pattern Enhancers') && (h.state.beamed?.[s.loc] || 0) + (m.n || 1) > 3 && 'only three people a turn can beam up or down here.' },
  'Barber Pole': {},
  'Baryon Buildup': { on: ship, onText: 'a ship', stack: true, mod: (s, t) => t.id === s.host && { s: { range: -2 } },
    tick: { at: 'start', whose: 'host', auto: true, run: (g) => { const e = g.holder(); if (e && e.k === 'on' && g.def(e.host).type === 'Facility' && !g.aboard(e.id).length) g.drop([g.id]); } } },
  Brainwash: { on: (e, h) => person(e) && e.k === 'table' && e.z === `table:${h.seat}`, onText: 'someone you’ve captured', play: (g) => {
    const [to] = g.pick(g.seat, g.ents((e) => e.c.type === 'Facility' && e.o === g.seat && e.k !== 'seeds'), 'Which outpost do they report to?');
    g.unfx([g.on], 'captive'); g.control([g.on], g.seat, null); if (to) g.move([g.on], `on:${to}`);
  } },
  'Bynars Weapon Enhancement': { stack: true, mod: (s, t) => myShips(s, t) && { s: { weapons: 2 } } },
  Calamarain: { on: mission, onText: 'a location your opponent chooses', onWho: 'opp', use: { label: 'Move or attack', once: 'turn', run: (g) => {
    const near = g.missions((e) => e.id === g.loc || g.distance(g.loc, e.id) <= 6), [to] = g.pick(g.seat, near, 'Where does it go? (RANGE 6)');
    if (to !== g.loc) g.move([g.id], `at:${to}`);
    const there = g.ents((e) => e.loc === to && ((e.c.type === 'Ship' && !e.card.dmg) || e.c.name === 'Mortal Q'));
    if (there.length && g.ask(g.seat, 'Attack something there? The event is discarded', [['yes', 'Attack'], ['no', 'Not now']]) === 'yes') { const [x] = g.pick(g.seat, there, 'Attack what?'); if (g.def(x).type === 'Ship') g.damage(x); else g.kill([x]); g.drop([g.id]); }
  } } },
  "Captain's Log": { mod: (s, t, h) => myShips(s, t) && h.people(`on:${t.id}`).some((c) => captains(t.c).includes(c.name)) && { s: { shields: 3, weapons: 3 } } },
  Discommendation: { on: (e) => person(e) && klingon(e.c), onText: 'a Klingon who survived a losing battle', mod: (s, t) => t.id === s.host && { aff: ['Non-Aligned'], lose: ['Honor'] }, play: (g) => g.score(g.state.cards[g.on].o, -5) },
  'Distortion Field': { on: planet, onText: 'a planet',
    hold: (s, m, h) => m.how === 'beam' && m.down && s.loc === m.toLoc && !(s.card.n > 0) && !h.table(m.seat, 'Pattern Enhancers') && 'nobody can beam down while it’s face up.',
    tick: { at: 'start', whose: 'mine', auto: true, run: (g) => { g.count(g.id, g.card.n ? -1 : 1); g.say(g.card.n ? 'The field is up again: no beaming down.' : 'The field is down this turn: beaming down is allowed.'); } } },
  Doppelganger: { tick: { at: 'move', run: (g) => {
    if (g.anywhere('Clone Machine')) return;
    const seen = new Map(), out = [];
    for (const e of g.ents((x) => x.c.type === 'Personnel' && unique(x.c) && x.loc && x.k !== 'seeds')) { const k = `${e.loc}:${e.c.name}`; if (seen.has(k)) { const pair = [seen.get(k), e.id]; out.push(pair.find((id) => g.moved.includes(id)) || e.id); } else seen.set(k, e.id); }
    g.drop(out.filter((id) => !g.ents((e) => e.c.name === 'Katherine Pulaski' && e.z === g.state.cards[id].z).length));
  } } },
  'Drag Net': { tick: { at: 'end', whose: 'mine', run: (g) => {
    const nets = g.ents((e) => e.c.name === 'Q-Net'); if (!nets.length || g.ask(g.seat, 'Move a Q-Net one space?', [['no', 'Leave them'], ['yes', 'Move one']]) === 'no') return;
    const [x] = g.pick(g.seat, nets, 'Which Q-Net?'), [to] = g.pick(g.seat, g.missions((e) => g.steps(e.id, g.state.cards[x].z.split(':')[1]) === 1), 'To the right of which mission?'); if (to) g.move([x], `at:${to}`);
  } } },
  'Drought Tree': { on: (e, h) => planet(e) && e.card.solved === h.seat, onText: 'a planet mission you completed', play: (g) => g.score(g.seat, 7),
    use: { label: 'Cut it down', who: 'opp', run: (g) => { const z = (s) => g.state.zones[`pl:${g.loc}:${s}`] || []; if (!z(g.seat).length || z(g.opp).length) { g.say('It takes an unopposed Away Team here.'); return; } g.score(g.opp, -7); g.drop([g.id]); } } },
  'Engage Shuttle Operations': {},
  'Espionage: Federation on Klingon': spy('Klingon'), 'Espionage: Klingon on Federation': spy('Federation'), 'Espionage: Romulan on Federation': spy('Federation'), 'Espionage: Romulan on Klingon': spy('Klingon'),
  'Gaps in Normal Space': { on: mission, onText: 'a gap: pick the mission on its left', hold: (s, m) => m.how === 'fly' && m.path.includes(s.loc) && 'there’s a gap of span 4 here. Add it to the RANGE used.' },
  'Genetronic Replicator': {},
  'Goddess of Empathy': { play: (g) => g.fx([g.id], { k: 'timer', t: { w: 'end', seat: null, n: 1 }, then: 'discard' }), stops: { interrupt: (s, c) => !['Kevin Uxbridge', 'Q2'].includes(c.name) && 'no interrupts can be played this turn.' } },
  'Heisenberg Compensators': { play: (g) => { const o = g.ents((e) => e.id !== g.id && e.c.name === 'Heisenberg Compensators'); if (o.length) { g.drop([...o.slice(0, 1).map((e) => e.id), g.id]); return; } g.drop(g.ents((e) => e.c.name === 'Alien Probe')); g.say('The top card of each draw deck is face up.'); } },
  'Holo-Projectors': {},
  'I Am Not a Merry Man!': { on: (e) => person(e) && klingon(e.c), onText: 'a Klingon', use: { label: 'Nullify a Q card here', once: 'turn', run: (g) => {
    const e = g.holder(), them = g.ents((x) => isQ(x.c) && x.id !== g.id && (x.k === 'stage' || x.loc === e?.loc)); const [x] = g.pick(g.seat, them, 'Nullify what?'); if (x) g.nullify([x]); else g.say('No Q card here to nullify.');
  } } },
  'Immortal Again': { now: true, play: (g) => {
    const q = g.ents((e) => e.c.name === 'Mortal Q'), pile = g.pile('discard', g.seat).filter((id) => ['Amanda Rogers', 'Q2'].includes(g.def(id).name));
    const how = pile.length && (!q.length || g.ask(g.seat, 'Immortal Again', [['q', 'Nullify Mortal Q'], ['swap', 'Exchange it for Amanda Rogers or Q2']]) === 'swap') ? 'swap' : 'q';
    if (how === 'swap') { const [x] = g.pick(g.seat, pile, 'Take which card?'); g.toHand([x]); } else { g.drop(q); g.drop(g.ents((e) => e.c.name === 'Calamarain')); }
  } },
  Interrogation: { on: (e, h) => person(e) && e.z === `table:${h.seat}`, onText: 'someone you’ve captured', tick: { at: 'start', whose: 'mine', run: (g) => {
    const e = g.holder(); if (!e) return; const who = g.def(e.id).name, them = e.o;
    const home = g.ents((x) => x.c.type === 'Facility' && x.o === them && x.k !== 'seeds').map((x) => x.id);
    if (g.ask(them, `${who} is asked: how many lights do you see?`, [['four', 'Four'], ['five', 'Five']]) === 'five') { const [to] = g.pick(them, home, 'Return to which outpost?'); g.unfx([e.id], 'captive'); if (to) g.move([e.id], `on:${to}`); g.score(g.seat, 10); g.drop([g.id]); } else g.score(g.seat, g.ents((x) => x.c.name === 'Madred' && x.o === g.seat && x.k === 'on' && g.def(x.host).type === 'Facility').length ? 2 : 1);
  } } },
  'Intruder Force Field': {},
  'Kivas Fajo - Collector': { now: true, play: (g) => { const w = g.ask(g.seat, 'Who draws three cards?', [['me', g.name(g.seat)], ['them', g.name(g.opp)]]); g.draw(w === 'me' ? g.seat : g.opp, 3); } },
  'Klim Dokachin': {}, 'Klingon Civil War': {},
  'Lore Returns': { on: (e, h) => ship(e) && (h.state.zones[`on:${e.id}`] || []).some((id) => h.def(id)?.name === 'Rogue Borg Mercenaries'), onText: 'a ship Rogue Borg have taken', play: (g) => g.control([g.on], g.seat, null) },
  "Lore's Fingernail": { mod: (s, t) => t.c.type === 'Personnel' && (soong(t.c) || t.c.name === 'Exocomp') && { aff: ['Non-Aligned'] } },
  'Lower Decks': { mod: (s, t) => t.c.type === 'Personnel' && t.o === s.o && t.c.uni === 'Universal' && !t.c.marks.includes('Hologram') && { s: { cunning: 2, integrity: 2, strength: 2 } } },
  'Masaka Transformations': { now: true, play: (g) => {
    const s = g.ask(g.seat, 'Whose hand is changed?', [['them', g.name(g.opp)], ['me', g.name(g.seat)]]) === 'me' ? g.seat : g.opp, hand = g.hand(s); g.toDeck(hand, 'bottom', true); g.draw(s, hand.length);
  } },
  'Metaphasic Shields': { stack: true, mod: (s, t, h) => { const n = myShips(s, t) && aboardWith(h, t.id, 'SCIENCE'); return n ? { s: { shields: 2 * n } } : null; } },
  "Mot's Advice": { on: person, onText: 'a personnel', mod: (s, t) => t.id === s.host && { add: [['Barbering']] } },
  'Neural Servo Device': { on: (e) => ship(e) && e.c.aff.includes('Non-Aligned'), onText: 'a non-aligned ship', now: true, play: (g) => {
    if (g.crewHas(g.on, 'SECURITY x2')) { g.say('2 SECURITY aboard stop it.'); return; }
    g.control([g.on, ...g.aboard(g.on).map((e) => e.id)], g.seat, { w: 'end', seat: null, n: 1 });
  } },
  'Nutational Shields': { stack: true, mod: (s, t, h) => { const n = myShips(s, t) && aboardWith(h, t.id, 'ENGINEER'); return n ? { s: { shields: 2 * n } } : null; } },
  'Particle Scattering Field': { on: mine((e) => ship(e) && /particle scattering/i.test(e.c.equipment || '')), onText: 'your ship with a Particle Scattering Device', hold: (s, m) => m.how === 'beam' && m.surface && s.loc === m.toLoc && 'no beaming to or from the planet here.', use: { label: 'Drop the field', run: (g) => g.drop([g.id]) } },
  'Pattern Enhancers': {},
  'Plasma Fire': { on: (e) => ship(e) && e.c.name !== 'Borg Ship', onText: 'a ship', play: (g) => {
    if (g.table(g.state.cards[g.on].o, 'Thermal Deflectors')) { g.say('Thermal Deflectors nullifies it.'); g.drop([g.id]); return; }
    g.fx([g.id], { k: 'timer', t: g.ends2(2), then: 'damage', every: 1, cure: 'SECURITY', drop: true, say: 'damages the ship' });
  } },
  'Q-Net': { on: mission, onText: 'between two locations: pick the one on its left', hold: (s, m, h) => m.how === 'fly' && m.crosses(s.loc) && h.people(`on:${m.id}`).reduce((n, c) => n + skill(c, 'Diplomacy'), 0) < 2 && 'no ship can pass without 2 Diplomacy aboard.' },
  'Raise the Stakes': { play: (g) => { if (g.ask(g.opp, 'Raise the Stakes: forfeit, or agree that the winner may keep a card from the loser’s deck?', [['agree', 'Agree'], ['quit', 'Forfeit the game']]) === 'quit') g.forfeit(g.opp); } },
  'Red Alert!': { play: (g) => { if (g.anywhere('Yellow Alert')) { g.say('Yellow Alert cancels it.'); g.drop([g.id]); } } },
  'Res-Q': { now: true, play: (g) => g.toHand(g.pick(g.seat, g.pile('discard', g.seat).filter((id) => id !== g.id), 'Take which card back?')) },
  'Revolving Door': { on: (e) => (e.c.type === 'Doorway' || e.c.name === 'Iconian Gateway' || e.c.name === 'Revolving Door') && e.k !== 'seeds' && e.k !== 'stage', onText: 'a doorway, an Iconian Gateway or another Revolving Door', play: (g) => {
    if (g.def(g.on).name === 'Revolving Door') { const under = g.state.cards[g.on].z.split(':')[1]; g.unfx([under], 'closed'); g.drop([g.on, g.id]); return; } g.fx([g.on], { k: 'closed', from: g.id });
  } },
  'Rishon Uxbridge': { on: (e) => e.c.type === 'Event' && e.k !== 'stage', onText: 'an event in play', play: (g) => g.fx([g.on], { k: 'safe', from: g.id, say: 'Kevin Uxbridge has to remove Rishon first' }) },
  Spacedock: { on: (e) => e.c.type === 'Facility' && /outpost/i.test(e.c.name), onText: 'an outpost' },
  'Static Warp Bubble': { play: (g) => { if (g.anywhere('The Traveler: Transcendence')) { g.say('The Traveler: Transcendence nullifies it.'); g.drop([g.id]); } }, tick: { at: 'end', whose: 'theirs', run: (g) => { const h = g.hand(g.opp); if (h.length) g.drop(g.pick(g.opp, h, 'Discard a card for Static Warp Bubble')); } } },
  'Subspace Warp Rift': { on: mission, onText: 'a location', tick: { at: 'fly', run: (g) => { if (g.trip.path.includes(g.loc)) g.damage(g.trip.id); } } },
  Supernova: { on: mission, onText: 'a mission, with Tox Uthat on your table', stops: { attempt: (s, loc) => s.loc === loc && 'there’s nothing left here.' }, play: (g) => {
    const tox = g.ents((e) => e.c.name === 'Tox Uthat' && e.z === `table:${g.seat}`);
    if (!tox.length) { g.say('It needs Tox Uthat on your table.'); g.drop([g.id]); return; }
    for (const e of g.ents((x) => x.loc === g.on && ['Ship', 'Facility'].includes(x.c.type) && x.k !== 'on' && !(x.c.name === 'Gomtuu' && g.aboard(x.id).length))) g.wreck(e.id, true);
    g.kill(g.ents((x) => x.loc === g.on && x.c.type === 'Personnel' && x.k === 'pl'));
    g.drop(g.ents((x) => x.loc === g.on && x.id !== g.id && ['at', 'pl'].includes(x.k) && x.c.type !== 'Personnel')); g.drop(g.state.zones[`seeds:${g.on}`] || []); g.drop(tox);
  } },
  'Telepathic Alien Kidnappers': { tick: { at: 'end', whose: 'any', run: (g) => {
    const h = g.hand(g.opp); if (!h.length) return;
    const t = g.ask(g.seat, 'Guess a card type in your opponent’s hand', ['Personnel', 'Ship', 'Event', 'Interrupt', 'Equipment', 'Artifact', 'Doorway', 'Facility', 'none'].map((x) => [x, x === 'none' ? 'Don’t guess' : x])); if (t === 'none') return;
    const [x] = g.pick(g.seat, h, 'Point to a card in their hand', 1, { blind: true }), right = g.def(x).type === t; g.show([x]); g.say(right ? 'A correct guess.' : 'A wrong guess.'); if (right) g.drop([x]);
  } } },
  'Tetryon Field': { on: mission, onText: 'a location', hold: (s, m, h) => m.how === 'fly' && m.path.includes(s.loc) && !h.people(`on:${m.id}`).some((c) => skill(c, 'Navigation')) && 'all ships must stop here unless Navigation is aboard.' },
  'The Charybdis': {},
  'The Mask of Korgano': { on: mine(person), onText: 'one of your personnel', mod: (s, t) => t.id === s.host && { au: !t.c.marks.includes('Alternate Universe') } },
  'The Traveler: Transcendence': { on: null, sides: true, play: (g) => g.drop(g.ents((e) => e.c.name === 'Static Warp Bubble')) },
  'Thermal Deflectors': { play: (g) => g.drop(g.ents((e) => e.c.name === 'Plasma Fire' && e.host && g.state.cards[e.host].o === g.seat)) },
  Transfiguration: { on: (e) => e.c.name === 'John Doe', onText: 'John Doe', use: { label: 'Nullify an event here', once: 'turn', run: (g) => { const e = g.holder(), [x] = g.pick(g.seat, g.ents((t) => t.c.type === 'Event' && t.c.name !== 'Transfiguration' && t.loc && t.loc === e?.loc), 'Nullify which event?'); if (x) g.nullify([x]); else g.say('No event here.'); } } },
  'Treaty: Federation/Klingon': treaty, 'Treaty: Federation/Romulan': treaty, 'Treaty: Romulan/Klingon': treaty,
  'Warp Core Breach': { on: (e) => ship(e) && e.c.name !== 'Borg Ship', onText: 'a ship', play: (g) => { if (g.anywhere('Into the Breach')) { g.say('Into the Breach nullifies it.'); g.drop([g.id]); return; } g.fx([g.id], { k: 'timer', t: g.end(g.state.cards[g.on].o, 1), then: 'wreck', cure: 'ENGINEER', drop: true, say: 'the ship explodes' }); } },
  'Wartime Conditions': {}, 'Where No One Has Gone Before': {},
  'Yellow Alert': { mod: (s, t) => t.c.type === 'Personnel' && t.o === s.o && { s: { cunning: 1 } }, play: (g) => g.drop(g.ents((e) => e.c.name === 'Red Alert!')) },
  'Zalkonian Storage Capsule': { use: { label: 'Store or take back a card', run: (g) => {
    const kept = (g.state.zones[`on:${g.id}`] || []), h = g.hand(g.seat), how = g.ask(g.seat, 'Zalkonian Storage Capsule', [...(h.length && !g.usedNow() ? [['in', 'Store a card from hand']] : []), ...(kept.length ? [['out', 'Take a card back']] : []), ['no', 'Nothing']]);
    if (how === 'in') { g.hide(g.pick(g.seat, h, 'Store which card?'), `on:${g.id}`); g.spent(); } else if (how === 'out') g.toHand(g.pick(g.seat, kept, 'Take back which card?'));
  } } },
};

export const EQUIPMENT = {
  'Engineering Kit': kit('OFFICER', 'ENGINEER'), 'Engineering PADD': kit('SCIENCE', 'ENGINEER'), 'Medical Kit': kit('OFFICER', 'MEDICAL'), 'Medical Tricorder': kit('SCIENCE', 'MEDICAL'), Tricorder: kit('ENGINEER', 'SCIENCE'),
  'Federation PADD': gear(['Federation'], { s: { cunning: 2 } }), 'Klingon PADD': gear(['Klingon'], { s: { cunning: 2 } }), 'Romulan PADD': gear(['Romulan'], { s: { cunning: 2 } }),
  'Klingon Disruptor': gear(['Klingon', 'Non-Aligned'], { s: { strength: 2 } }), 'Romulan Disruptor': gear(['Romulan', 'Non-Aligned'], { s: { strength: 2 } }), 'Starfleet Type II Phaser': gear(['Federation', 'Non-Aligned'], { s: { strength: 2 } }),
  'Echo Papa 607 Killer Drone': { use: { label: 'Use it in this battle', run: (g) => { const b = g.state.battle; if (b?.kind !== 'away') { g.say('It’s used during a personnel battle.'); return; } g.count(g.id, 1); g.battleBonus(g.seat, 10 * ((g.card.n || 0) + 1)); } } },
  'I.P. Scanner': {},
  'Mona Lisa': { lost: (g) => g.score(g.by, -25) },
  'Plasmadyne Relay': { stack: true, mod: (s, t) => t.id === s.host && (t.c.type === 'Ship' ? { s: { range: 2, shields: 2 } } : t.c.type === 'Facility' && { s: { shields: 4 } }) },
};
