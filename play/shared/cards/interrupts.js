// Interrupts. They're played in the middle of the table, and discarded once done.
//   on(e, h)  the kinds of card one is played on. Without it, it isn't played on anything
//   stays     it stays on that card afterwards
import { android, attributes, au, klingon, leader, male, skill, soong, tractor, unique } from './facts.js';
import { DILEMMAS } from './dilemmas.js';

const inPlay = (e) => e.k !== 'seeds' && e.k !== 'stage';
const ship = (e) => e.c.type === 'Ship' && inPlay(e), person = (e) => e.c.type === 'Personnel' && inPlay(e), mission = (e) => e.c.type === 'Mission';
const mine = (f) => (e, h) => f(e, h) && e.o === h.seat, theirs = (f) => (e, h) => f(e, h) && e.o !== h.seat;
const event = (e) => e.c.type === 'Event' && inPlay(e), named = (...names) => (e) => names.includes(e.c.name) && e.k !== 'seeds';
const now = { w: 'end', seat: null, n: 1 };
const other = (g) => g.ents((e) => e.k === 'stage' && e.id !== g.id);
const num = (v) => Number(v) || 0;
// Cards just played, to be nullified: `f` says which.
const counter = (f, text = 'Nullify which card?') => (g) => { const [x] = g.pick(g.seat, f(g), text); if (x) g.nullify([x]); else g.say('There’s nothing here it can nullify.'); };
const message = (aff) => ({ on: (e) => ship(e) && e.c.aff.includes(aff), onText: `a ${aff} ship`, stays: true, play: (g) => {
  const e = g.ent(g.on), posts = g.ents((x) => x.c.type === 'Facility' && inPlay(x) && x.c.aff.includes(aff) && /outpost/i.test(x.c.name)).sort((a, b) => g.distance(e.loc, a.loc) - g.distance(e.loc, b.loc));
  if (!posts.length) { g.say(`There’s no ${aff} outpost to return to.`); g.drop([g.id]); return; }
  g.fx([g.id], { k: 'timer', reach: posts[0].loc, say: 'discarded on reaching the outpost' }); g.fx([e.id], { k: 'orders', to: posts[0].loc, from: g.id, say: `return to ${posts[0].c.name} at ${g.def(posts[0].loc).name}` });
}, reached: (g) => { const e = g.holder(); if (e) g.unfx([e.id], 'orders'); g.drop([g.id]); } });
const glance = (z, text, secs) => (g) => { g.look(z(g)); g.say(`${text} for about ${secs} seconds, then close the window.`); };
const scan = (is, kind, secs) => ({ on: is, onText: `a ${kind} mission`, play: (g) => { g.look(`seeds:${g.on}`); g.say(`Look at the cards under it for about ${secs} seconds.`); } });

export const INTERRUPTS = {
  'Alien Groupie': { on: (e, h) => mission(e) && e.planet && e.card.solved !== undefined && (h.state.zones[`pl:${e.id}:${e.card.solved}`] || []).length > 0, onText: 'an Away Team that has just completed a planet mission', play: (g) => {
    const s = g.state.cards[g.on].solved; g.fx(g.rand(g.ents((e) => person(e) && e.z === `pl:${g.on}:${s}` && male(e.c)), 1, 'is delayed'), { k: 'hold', only: 'beam', t: g.endOf(s, 1) });
  } },
  'Amanda Rogers': { q: true, play: counter((g) => other(g).filter((e) => (e.c.type === 'Interrupt' && !['Kevin Uxbridge', 'Amanda Rogers'].includes(e.c.name)) || e.c.type === 'Artifact')) },
  'Anti-Matter Spread': { play: (g) => {
    const b = g.state.battle, them = b?.kind === 'ship' ? g.ents((e) => ship(e) && e.o !== g.seat && e.loc === b.loc) : [];
    if (b?.target && g.def(b.target).name === 'Borg Ship' || !them.length) { g.today('borg16'); g.say('The Borg Ship has WEAPONS 16 this turn.'); return; }
    for (const e of them) { const n = g.aboard(e.id).filter((x) => attributes(x.c)[1] < 8).length; if (n) g.fx([e.id], { k: 'stat', s: { weapons: -n }, t: now }); }
    g.rebattle();
  } },
  'Arbiter of Succession': { play: (g) => {
    const spots = new Map(); for (const e of g.ents((x) => person(x) && klingon(x.c) && leader(x.c) && x.loc)) spots.set(e.loc, [...(spots.get(e.loc) || []), e]);
    const places = [...spots].filter(([, l]) => l.length > 1).map(([loc]) => loc); if (!places.length) { g.say('It takes two Klingon leaders at one location.'); return; }
    const [loc] = g.pick(g.seat, places, 'At which location?'), two = spots.get(loc).sort((a, b) => attributes(b.c)[2] - attributes(a.c)[2]).slice(0, 2), d = attributes(two[0].c)[2] - attributes(two[1].c)[2];
    const won = d > 0 ? two[0] : g.ent(g.rand(two, 1, 'wins')[0]), lost = two.find((e) => e.id !== won.id);
    if (attributes(won.c)[2] > 2 * attributes(lost.c)[2]) g.kill([lost.id]); else g.stop([lost.id], 0);
    g.score(won.o, 10); g.drop(g.ents((e) => e.c.name === 'Klingon Civil War')); g.put(`on:${won.id}`);
  }, lost: (g) => { const e = g.holder(); if (e) { g.score(e.o, -10); g.score(1 - e.o, 10); } } },
  'Asteroid Sanctuary': { on: ship, onText: 'a ship with 2 Navigation aboard', play: (g) => { if (g.crewHas(g.on, 'Navigation x2')) g.fx([g.on], { k: 'safe', hide: true, t: now, say: 'can’t be attacked' }); else g.say('It needs 2 Navigation aboard.'); } },
  'Auto-Destruct Sequence': { on: mine(ship), onText: 'one of your ships', play: (g) => g.fx([g.on], { k: 'timer', t: { w: 'end', seat: g.seat, n: 1 }, then: 'blast', say: 'self-destructs' }) },
  'Barclay Transporter Phobia': { play: (g) => { const them = g.ents((e) => person(e) && (g.state.beam || []).includes(e.id)), from = them.length ? them : g.ents((e) => person(e) && e.o === g.opp && e.loc); const who = them.length ? g.rand(from, 1, 'refuses to beam') : g.pick(g.seat, from, 'Nobody has just beamed. Who refuses?'); g.fx(who, { k: 'hold', only: 'beam', say: 'until cured with Plexing' }); } },
  'Brain Drain': { on: person, onText: 'a personnel', alt: 'double Interphasic Plasma Creatures', play: (g) => g.fx([g.on], { k: 'skill', lose: 'all', set: { cunning: 0 }, t: now }), or: { when: (g) => g.anywhere('Interphasic Plasma Creatures'), run: (g) => { for (const s of [0, 1]) if (g.table(s, 'Interphasic Plasma Creatures')) g.fx(g.ents((e) => person(e) && e.o === s), { k: 'stat', s: { strength: -2 }, t: now }); } } },
  Countermanda: { play: (g) => {
    const k = g.ents((e) => e.c.name === 'Telepathic Alien Kidnappers'), r = other(g).filter((e) => ['Res-Q', 'Palor Toff - Alien Trader', 'Gift of the Tormentor'].includes(e.c.name));
    if (k.length && (!r.length || g.ask(g.seat, 'Countermanda', [['k', 'Nullify Telepathic Alien Kidnappers'], ['r', 'Suspend the card just played']]) === 'k')) { g.nullify(k.slice(0, 1)); return; }
    if (!r.length) { g.say('There’s nothing here for it to counter.'); return; }
    g.out(g.pick(g.seat, g.pile('discard', g.opp), 'Put which three cards out of play?', 3));
  } },
  Crosis: { on: named('Rogue Borg Mercenaries'), onText: 'Rogue Borg', stays: true },
  "Data's Medals": { on: mine((e) => person(e) && leader(e.c)), onText: 'your leader in a battle you just won', stays: true, play: (g) => g.score(g.seat, 5), lost: (g) => { const e = g.holder(); if (e) g.score(e.o, -5); } },
  'Dead In Bed': { on: (e) => person(e) && (e.card.fx || []).some((f) => f.k === 'stasis' && f.by !== 'Off Switch'), onText: 'someone in stasis', play: (g) => g.kill([g.on]) },
  'Destroy Radioactive Garbage Scow': { on: named('Radioactive Garbage Scow'), onText: 'a Radioactive Garbage Scow', play: (g) => {
    const loc = g.ent(g.on).loc; g.drop([g.on]); g.kill(g.ents((e) => person(e) && e.loc === loc && e.k === 'pl' && !g.table(e.o, 'Thermal Deflectors')));
    if (g.state.cards[loc].solved === undefined) g.worth(loc, Math.max(0, num(g.def(loc).points) - 10));
  } },
  'Devidian Foragers': { play: (g) => {
    const s = g.ask(g.seat, 'Which discard pile?', [['me', g.name(g.seat)], ['them', g.name(g.opp)]]) === 'me' ? g.seat : g.opp, two = g.pick(g.seat, g.pile('discard', s).filter((id) => g.def(id).type === 'Personnel'), 'Choose two personnel to put out of play', 2);
    const sum = [0, 0, 0]; for (const id of two) attributes(g.def(id)).forEach((v, i) => { sum[i] += v; }); g.out(two);
    g.fx(g.pick(g.seat, g.ents((e) => person(e) && e.o === g.seat && au(e.c)), 'Who gains their attributes?'), { k: 'stat', s: { integrity: sum[0], cunning: sum[1], strength: sum[2] }, t: now });
  } },
  'Disruptor Overload': { on: (e) => ship(e) || (mission(e) && e.planet), onText: 'a ship or an Away Team’s planet', play: (g) => {
    const gear = g.ents((e) => inPlay(e) && (e.c.type === 'Equipment' || e.c.type === 'Artifact') && (e.host === g.on || (e.k === 'pl' && e.loc === g.on))); if (gear.length) g.drop(g.rand(gear, 1, 'is destroyed')); else g.say('There’s no Equipment there.');
  } },
  'Distortion of Space/Time Continuum': { on: ship, onText: 'a ship', play: (g) => { const e = g.ent(g.on); g.unstop([e.id, ...g.aboard(e.id).map((x) => x.id), ...g.ents((x) => person(x) && x.o === e.o && x.loc === e.loc && x.k === 'pl').map((x) => x.id)]); g.range(e.id, 0); } },
  'Emergency Transporter Armbands': { play: (g) => {
    const from = [...new Set(g.ents((e) => person(e) && e.o === g.seat && e.loc && e.c).map((e) => e.z))]; if (!from.length) { g.say('You have nobody to beam.'); return; }
    const z = g.place(g.seat, 'Beam people from where?', from), who = g.pick(g.seat, g.ents((e) => person(e) && e.o === g.seat && e.z === z), 'Who beams?', 99, { upTo: true }), loc = g.ent(who[0]).loc;
    const to = [...(g.ent(loc).planet ? [`pl:${loc}:${g.seat}`] : []), ...g.ents((e) => ['Ship', 'Facility'].includes(e.c.type) && inPlay(e) && e.o === g.seat && e.loc === loc).map((e) => `on:${e.id}`)].filter((x) => x !== z);
    if (!to.length) { g.say('There’s nowhere here to beam to.'); return; } g.unfx(who, 'stasis'); g.move(who, g.place(g.seat, 'Beam to where?', to));
  } },
  'End Transmission': { play: (g) => { g.say('The turn ends now. Things due at the end of it wait until the end of your next turn.'); g.delay(); g.endTurn(); } },
  'Energy Vortex': { play: (g) => { const l = g.state.played; if (!l || l.seat !== g.opp || !g.state.cards[l.id] || g.def(l.id)?.type === 'Interrupt') { g.say('Your opponent hasn’t just played a card it can return.'); return; } g.toHand([l.id]); g.replay(g.opp); } },
  'Escape Pod': { on: ship, onText: 'a ship being destroyed', play: (g) => { const e = g.ent(g.on), crew = g.aboard(e.id).map((x) => x.id); g.hide(crew, null, e.loc); g.fx(crew, { k: 'away', say: 'in an escape pod. Beam them up to rescue them', pod: true }); g.put(`at:${e.loc}`); } },
  'Eyes in the Dark': { play: (g) => {
    const at = g.state.attempt; if (!at || !g.groupHas(at.grp, 'Empathy')) { g.say('It’s played facing a dilemma, with Empathy present.'); return; }
    const ships = g.ents((e) => ship(e) && e.o === g.opp && g.aboard(e.id).length), [s] = g.pick(g.seat, ships, 'Borrow from which ship?'); if (!s) { g.say('Your opponent has no crewed ship.'); return; }
    const [x] = g.rand(g.aboard(s), 1, 'lends their skills'), [i, c, t] = attributes(g.live(x)), [who] = g.ents((e) => person(e) && e.z === at.grp && skill(e.c, 'Empathy'));
    g.fx([who.id], { k: 'stat', s: { integrity: i, cunning: c, strength: t }, add: [...g.skills(x)], t: now, say: `sees through ${g.def(x).name}` });
  } },
  'Fire Sculptor': { play: (g) => {
    const f = g.ents((e) => ['Plasma Fire', 'Warp Core Breach', 'Frigid'].includes(e.c.name) && inPlay(e)), foes = g.ents((e) => ship(e) && e.o === g.opp);
    if (f.length && g.ask(g.seat, 'Fire Sculptor', [['move', 'Move a fire, or nullify Frigid'], ['melt', 'Melt a card in a discard pile']]) === 'move') {
      const [x] = g.pick(g.seat, f, 'Which card?'); if (g.def(x).name === 'Frigid') { g.nullify([x]); return; }
      const from = g.ent(x).loc, near = Math.min(...foes.map((e) => g.distance(from, e.loc))); const [to] = g.pick(g.seat, foes.filter((e) => g.distance(from, e.loc) === near), 'Onto which ship?'); if (to) g.carry(x, `on:${to}`); return;
    }
    g.out(g.pick(g.seat, [...g.pile('discard', 0), ...g.pile('discard', 1)], 'Melt which card?'));
  } },
  'Full Planet Scan': scan((e) => mission(e) && e.planet, 'planet', 20),
  Hail: { on: ship, onText: 'a ship flying by one of yours', play: (g) => {
    const mineAt = g.ents((e) => ship(e) && e.o === g.seat && e.loc).map((e) => e.loc), e = g.ent(g.on);
    if (g.ask(g.seat, 'Hail', [['stop', 'Make it stop at your ship'], ['peace', 'Two ships can’t battle this turn']]) === 'stop') { const t = g.state.trip, by = mineAt.filter((l) => t?.id === e.id && t.path.includes(l)); if (!by.length) { g.say('It didn’t just fly past one of your ships.'); return; } const [to] = g.pick(g.seat, [...new Set(by)], 'Where does it stop?'); g.move([e.id], `sp:${to}:${e.o}`); g.stop([e.id], 0); return; }
    const [b] = g.pick(g.seat, g.ents((x) => ship(x) && x.id !== e.id), 'And which other ship?'); g.fx([e.id], { k: 'safe', from1: b, t: now, say: `no battle with ${g.def(b).name}` }); g.fx([b], { k: 'safe', from1: e.id, t: now, say: `no battle with ${e.c.name}` });
  } },
  'Honor Challenge': { play: (g) => {
    const b = g.state.battle; if (b?.kind !== 'away') { g.say('It’s played just after a personnel battle begins.'); return; }
    const all = b.rows.flatMap((r) => [r.a, r.b]).filter(Boolean).map((id) => g.ent(id)), dead = [];
    for (const s of [0, 1]) { const k = all.filter((e) => e.o === s && klingon(e.c) && skill(e.c, 'Honor')).length, t = all.filter((e) => e.o !== s && skill(e.c, 'Treachery')); if (k && t.length) dead.push(...g.pick(s, t, 'Who do your Klingons kill?', k)); }
    if (dead.length) g.kill(dead); else g.say('No Klingon with Honor faces anyone with Treachery.');
  } },
  'Howard Heirloom Candle': { play: (g) => {
    const c = g.ents((e) => e.c.name === 'Coalescent Organism' && inPlay(e)), facing = g.state.attempt?.cur && ['Anaphasic Organism', 'Empathic Echo'].includes(g.def(g.state.attempt.cur).name);
    const how = g.ask(g.seat, 'Howard Heirloom Candle', [...(facing ? [['double', `Double ${g.def(g.state.attempt.cur).name}`]] : []), ...(c.length ? [['null', 'Nullify Coalescent Organism']] : []), ['morph', 'Anya or Salia can’t morph this turn']]);
    if (how === 'null') g.nullify(c.slice(0, 1)); else if (how === 'double') g.double(g.state.attempt.cur);
  } },
  Hugh: { play: (g) => {
    const r = g.ents((e) => e.c.name === 'Rogue Borg Mercenaries' && inPlay(e)); if (r.length && g.ask(g.seat, 'Hugh', [['rogue', 'Destroy all Rogue Borg at one location'], ['ship', 'The Borg Ship doesn’t attack this turn']]) === 'rogue') { const [x] = g.pick(g.seat, r, 'Which Rogue Borg?'), loc = g.ent(x).loc; g.drop(r.filter((e) => e.loc === loc)); } else g.today('calm');
  } },
  "Humuhumunukunukuapua'a": { on: mission, onText: 'a location', play: (g) => {
    g.fx(g.ents((e) => person(e) && e.loc === g.on && e.o === g.seat && skill(e.c, 'Youth')), { k: 'stat', s: { cunning: 4, strength: 4 }, t: now }); g.fx(g.ents((e) => person(e) && e.loc === g.on && e.o === g.opp && e.c.aff.includes('Non-Aligned')), { k: 'stat', s: { cunning: -4, strength: -4 }, t: now });
  } },
  'Incoming Message - Federation': message('Federation'), 'Incoming Message - Klingon': message('Klingon'), 'Incoming Message - Romulan': message('Romulan'),
  'Incoming Message: Attack Authorization': { on: (e) => ship(e) && e.c.aff.includes('Federation'), onText: 'a Federation ship', play: (g) => {
    const crew = g.aboard(g.on), e = g.ent(g.on); if (!crew.some((x) => skill(x.c, 'Treachery'))) { g.say('Nobody aboard has Treachery.'); return; } if (crew.some((x) => skill(x.c, 'V.I.P.')) && g.ask(e.o, 'A V.I.P. is aboard. Ignore the order?', [['yes', 'Ignore it'], ['no', 'Attack']]) === 'yes') return;
    const [x] = g.pick(g.seat, g.ents((t) => ship(t) && t.loc === e.loc && t.id !== e.id), 'Which ship must it attack?'); if (x) { g.fx([e.id], { k: 'orders', say: `attack ${g.def(x).name} now`, chase: x, t: now }); g.today(`attack:${e.id}`); } else g.say('There’s no other ship here.');
  } },
  Isabella: { on: (e, h) => (ship(e) && e.c.name !== 'Borg Ship' && /nebula/i.test(h.def(e.loc)?.name || '')) || (person(e) && skill(e.c, 'Greed') > 0), onText: 'a ship at a nebula, or someone with Greed who just exploited a Worshiper', play: (g) => { const e = g.ent(g.on); if (e.c.type === 'Ship') { g.fx([g.id], { k: 'timer', t: g.end(g.seat, 1), then: 'wreck', cure: 'Youth', drop: true, say: 'the ship is destroyed' }); g.put(`on:${g.on}`); } else g.kill([g.on]); } },
  'Jaglom Shrek - Information Broker': { play: glance((g) => `deck:${g.opp}`, 'Look through your opponent’s deck', 20) },
  Jamaharon: { play: (g) => {
    const h = g.ents((e) => e.c.name === "Horga'hn" && inPlay(e)), p = g.state.attempt?.cur && g.def(g.state.attempt.cur).name === 'Parallel Romance', risa = g.missions((e) => /risa/i.test(e.c.name));
    const how = g.ask(g.seat, 'Jamaharon', [...(h.length ? [['h', 'Nullify Horga’hn']] : []), ...(p ? [['p', 'Nullify Parallel Romance']] : []), ...(risa.length ? [['r', 'Move a man alone on a planet to Risa']] : []), ['no', 'Nothing']]);
    if (how === 'h') g.nullify(g.pick(g.seat, h, 'Which?')); else if (how === 'p') g.nullify([g.state.attempt.cur]); else if (how === 'r') { const [x] = g.pick(g.seat, g.ents((e) => person(e) && male(e.c) && e.k === 'pl' && (g.state.zones[e.z] || []).length === 1), 'Who goes to Risa?'); if (x) g.move([x], `pl:${risa[0].id}:${g.ent(x).o}`); }
  } },
  'Kevin Uxbridge': { q: true, on: (e) => inPlay(e) && ((e.c.type === 'Event' && !e.c.name.startsWith('Treaty') && !['Calamarain', 'Holo-Projectors', 'Immortal Again', 'Klingon Civil War', 'Transfiguration'].includes(e.c.name)) || (e.c.type === 'Artifact' && /as an event|play(s|ed)? on (table|any|one)/i.test(e.c.text || ''))), onText: 'an event in play, or an artifact in play as one', play: (g) => {
    const r = (g.state.cards[g.on].fx || []).find((f) => f.k === 'safe' && f.from && g.def(f.from)?.name === 'Rishon Uxbridge'); if (r) g.say('Rishon Uxbridge takes the blow.'); g.nullify([r ? r.from : g.on]);
  } },
  'Kevin Uxbridge: Convergence': { q: true, on: mission, onText: 'a location', play: (g) => { const e = g.ents((x) => event(x) && x.loc === g.on && x.c.name !== 'Calamarain'); if (e.length) g.nullify(e); else g.say('There are no events there.'); } },
  'Klingon Death Yell': { on: (e) => e.c.type === 'Personnel' && e.k === 'discard' && klingon(e.c) && skill(e.c, 'Honor') > 0, piles: true, onText: 'a Klingon with Honor who was just killed', play: (g) => g.score(g.seat, 5) },
  'Klingon Painstik': { play: (g) => {
    const a = g.ents((e) => e.c.name === 'Arbiter of Succession' && inPlay(e)), dead = (g.state.fallen || []).filter((id) => g.state.cards[id] && unique(g.def(id)));
    const how = a.length && (!dead.length || g.ask(g.seat, 'Klingon Painstik', [['a', 'Take back Arbiter of Succession'], ['d', 'Someone just killed can’t return']]) === 'a') ? 'a' : 'd';
    if (how === 'a') { const e = g.ent(a[0].host); if (e) g.score(e.o, -10); g.toHand([a[0].id]); } else if (dead.length) g.out(g.pick(g.seat, dead, 'Who can’t return?')); else g.say('There’s nothing for it to do.');
  } },
  'Klingon Right of Vengeance': { play: (g) => { const f = (g.state.fallen || []).filter((id) => g.state.cards[id] && klingon(g.def(id))), at = g.state.fought; if (!f.length || !at) { g.say('It’s played when a Klingon is killed in a personnel battle.'); return; } const k = g.ents((e) => person(e) && klingon(e.c) && e.o === g.seat && e.loc === at); g.unstop(k.map((e) => e.id)); g.fx(k, { k: 'stat', x: { strength: 2 }, t: now }); g.today(`fight:${at}`); g.say('They may attack again now.'); } },
  'La Forge Maneuver': { on: (e, h) => ship(e) && (e.card.fx || []).some((f) => f.k === 'cloak') && h.def(e.loc)?.marks.some((m) => m.includes('Planet')), onText: 'a cloaked ship at a planet', play: (g) => g.unfx([g.on], 'cloak') },
  'Latinum Payoff': { play: (g) => { const w = g.state.wrecked; if (!w || w.by !== g.seat) { g.say('It’s played when your ship destroys another in battle.'); return; } if (!g.ents((e) => person(e) && e.o === g.seat && e.k === 'on' && e.loc === w.loc && skill(e.c, 'Greed')).length) { g.say('It needs Greed aboard your ship.'); return; } g.score(g.seat, 3 * w.officers); } },
  'Life-Form Scan': { play: glance((g) => `hand:${g.opp}`, 'Look at your opponent’s hand', 10) },
  'Long-Range Scan': { on: ship, onText: 'a ship', play: (g) => { if (/long-range scan shielding/i.test(g.def(g.on).equipment || '')) { g.say('Its hull hides it from long-range scans.'); return; } g.look(`on:${g.on}`); } },
  'Loss of Orbital Stability': { on: (e, h) => ship(e) && h.def(e.loc)?.marks.some((m) => m.includes('Planet')), onText: 'a ship at a planet', stays: true, play: (g) => { const o = g.state.cards[g.on].o; g.fx([g.on], { k: 'hold', t: g.endOf(o, 1) }); g.fx([g.id], { k: 'timer', t: g.end(o, 1), then: 'sink', drop: true, say: 'destroyed unless SHIELDS are over 4' }); } },
  'Near-Warp Transport': { on: mine(ship), onText: 'your ship', play: (g) => {
    const e = g.ent(g.on), i = g.state.zones.line.indexOf(e.loc), next = [g.state.zones.line[i - 1], g.state.zones.line[i + 1]].filter(Boolean), to = next.flatMap((l) => [...(g.ent(l).planet ? [`pl:${l}:${g.seat}`] : []), ...g.ents((x) => ['Ship', 'Facility'].includes(x.c.type) && inPlay(x) && x.o === g.seat && x.loc === l).map((x) => `on:${x.id}`)]);
    if (!to.length) { g.say('There’s nowhere next door to beam to.'); return; } const who = g.pick(g.seat, g.ents((x) => x.host === e.id && ['Personnel', 'Equipment'].includes(x.c.type)), 'Who and what goes? (up to six)', 6, { upTo: true }); g.move(who, g.place(g.seat, 'Beam to where?', to));
  } },
  'Off Switch': { on: (e) => person(e) && android(e.c), onText: 'an android', play: (g) => g.fx([g.on], { k: 'stasis', t: now }), or: { when: (g) => other(g).some((e) => e.c.name === 'Off Switch'), run: counter((g) => other(g).filter((e) => e.c.name === 'Off Switch')) } },
  'Palor Toff - Alien Trader': { play: (g) => g.toHand(g.pick(g.seat, g.pile('discard', g.seat).filter((id) => g.def(id).type !== 'Personnel'), 'Take which card back?')) },
  'Parallax Arguers': { play: (g) => {
    const p = other(g).filter((e) => e.c.name === 'Parallax Arguers'), how = g.ask(g.seat, 'Parallax Arguers', [...(p.length ? [['null', 'Nullify theirs, and score 5 more']] : []), ['cool', 'That was cool: 5 points'], ['argue', 'You just argued: play an event now']]);
    if (how === 'null') { g.nullify([p[0].id]); g.score(g.seat, 10); } else if (how === 'cool') g.score(g.seat, 5); else g.replay(g.seat);
  } },
  'Particle Fountain': { on: (e, h) => mission(e) && e.planet && e.card.solved === h.seat, onText: 'a planet mission you’ve just completed', play: (g) => { if (g.groupHas(`pl:${g.on}:${g.seat}`, 'ENGINEER x2')) { g.score(g.seat, 5); g.put(`at:${g.on}`); } else g.say('It needs 2 ENGINEER in the Away Team.'); } },
  'Phaser Burns': { play: (g) => {
    const b = g.state.battle; if (b?.kind !== 'away') { g.say('It’s played during a personnel battle.'); return; } const my = b.seat === g.seat ? 'a' : 'b', foe = my === 'a' ? 'b' : 'a', o = g.opp;
    if (g.table(o, 'Thermal Deflectors')) { g.say('Thermal Deflectors nullifies it.'); return; } if (!g.groupHas(b[my], 'phaser OR disruptor')) { g.say('You need a phaser or disruptor there.'); return; } g.kill(g.rand(b.rows.map((r) => r[foe]).filter((id) => id && g.state.cards[id]), 2, 'die'));
  } },
  Plexing: { play: (g) => {
    const names = ['Empathic Echo', 'Parallax Arguers', 'System-Wide Cascade Failure', 'Thought Maker'], them = other(g).filter((e) => names.includes(e.c.name)), ill = g.ents((e) => person(e) && (e.card.fx || []).some((f) => ['Frame of Mind', 'Barclay Transporter Phobia', 'System-Wide Cascade Failure'].includes(f.by)));
    const [x] = g.pick(g.seat, [...them, ...ill], 'Nullify or cure what?'); if (!x) { g.say('There’s nothing for it to cure.'); return; } if (g.ent(x).k === 'stage') g.nullify([x]); else g.cure([x], ['Frame of Mind', 'Barclay Transporter Phobia', 'System-Wide Cascade Failure']);
  } },
  Q2: { q: true, play: counter((g) => other(g).filter((e) => ['Amanda Rogers', 'Kevin Uxbridge'].includes(e.c.name) || (e.c.type === 'Dilemma' && DILEMMAS[e.c.name]?.q))) },
  'Rescue Captives': { play: (g) => {
    const c = g.ents((e) => e.c.type === 'Personnel' && e.o === g.seat && (e.card.fx || []).some((f) => f.k === 'captive')); if (!c.length) { g.say('None of yours are captive.'); return; }
    const [to] = g.pick(g.seat, g.ents((e) => e.c.type === 'Facility' && e.o === g.seat && inPlay(e)), 'Return them to which outpost?'); g.unfx(c, 'captive'); g.drop(g.ents((e) => ['Interrogation', 'Brainwash', 'Torture'].includes(e.c.name) && c.some((x) => x.id === e.host))); if (to) g.move(c, `on:${to}`);
  } },
  'Rogue Borg Mercenaries': { on: (e, h) => ship(e) && h.people(`on:${e.id}`).length > 0, onText: 'a ship with people aboard', stays: true, play: (g) => g.borg(g.on), tick: { at: 'start', whose: 'any', run: (g) => { const e = g.holder(); const first = e && (g.state.zones[`on:${e.id}`] || []).find((id) => g.def(id)?.name === 'Rogue Borg Mercenaries'); if (first === g.id && g.aboard(e.id).length) g.borg(e.id); } } },
  'Romulan Ambush': { on: theirs((e) => ship(e) && num(e.c.shields) < 6), onText: 'an opponent’s ship with SHIELDS under 6, where you have a D’deridex', play: (g) => {
    const e = g.ent(g.on); if (!g.ents((x) => ship(x) && x.o === g.seat && /d'deridex/i.test(x.c.shipClass || '') && x.loc === e.loc).length) { g.say('You need a D’deridex-class ship there.'); return; } const [x] = g.pick(g.seat, g.aboard(e.id), 'Who is captured?'); if (x) g.captive([x], g.seat); g.wreck(e.id);
  } },
  Scan: scan((e) => mission(e) && e.space, 'space', 20),
  'Security Sacrifice': { play: (g) => {
    const q = g.pending('kill'); if (!q) { g.say('It’s played when someone has been randomly selected to die.'); return; } const d = g.ent(q.ids[0]), s = g.ents((e) => person(e) && e.z === d.z && e.o === d.o && skill(e.c, 'SECURITY') && !q.ids.includes(e.id)); const [x] = g.pick(g.seat, s, `Who dies instead of ${d.c.name}?`); if (x) g.swap(d.id, x); else g.say('There’s no SECURITY there.');
  } },
  'Seize Wesley': { on: theirs((e, h) => ship(e) && (h.state.zones[`on:${e.id}`] || []).some((id) => h.def(id)?.name === 'Ktarian Game')), onText: 'an opponent’s ship under the Ktarian Game', play: (g) => { const c = g.aboard(g.on), w = c.filter((e) => e.c.name === 'Wesley Crusher'), k = (g.state.zones[`on:${g.on}`] || []).find((id) => g.def(id).name === 'Ktarian Game'); g.fx(c.filter((e) => !w.includes(e)), { k: 'off', from: k }); if (w.length) g.captive(w, g.seat); } },
  'Senior Staff Meeting': { on: mine((e, h) => ship(e) && h.def(e.loc)?.marks.some((m) => m.includes('Space'))), onText: 'your ship, just before it attempts a space mission', play: (g) => { if (!g.crewHas(g.on, 'OFFICER + ENGINEER + MEDICAL + SCIENCE + SECURITY')) { g.say('It needs OFFICER, ENGINEER, MEDICAL, SCIENCE and SECURITY aboard.'); return; } g.fx([g.on], { k: 'mark', skip: 'Dilemma', t: now, say: 'the first dilemma it meets is discarded' }); } },
  'Ship Seizure': { play: (g) => {
    const tugs = g.ents((e) => ship(e) && e.o === g.seat && tractor(e.c) && g.aboard(e.id).length).map((e) => e.loc), e = g.ents((x) => ship(x) && x.o === g.opp && tugs.includes(x.loc) && !g.aboard(x.id).length && x.k !== 'on'); if (e.length) g.drop(g.pick(g.seat, e, 'Tow away which empty ships?', 99, { upTo: true })); else g.say('There’s no empty ship where you have a tractor beam.');
  } },
  'Subspace Interference': { play: counter((g) => g.ents((e) => inPlay(e) || e.k === 'stage').filter((e) => e.id !== g.id && (/^Incoming Message/.test(e.c.name) || ['Hail', 'Subspace Schism'].includes(e.c.name)))) },
  'Subspace Schism': { play: (g) => { const d = g.state.drew; if (!d || !g.state.cards[d.id] || !g.state.cards[d.id].z.startsWith('hand')) { g.say('Nobody has just drawn a card.'); return; } g.drop([d.id]); g.draw(d.seat, 1); } },
  'Tachyon Detection Grid': { on: (e) => ship(e) && (e.card.fx || []).some((f) => f.k === 'cloak'), onText: 'a cloaked ship', play: (g) => { if (g.ents((e) => ship(e) && e.o === g.seat).length < 4) { g.say('You need four ships in play.'); return; } g.unfx([g.on], 'cloak'); g.fx([g.on], { k: 'mark', nocloak: true, t: now, say: 'can’t cloak' }); } },
  'Temporal Narcosis': { play: (g) => { const t = ["Horga'hn", 'Revolving Door', 'Emergency Transporter Armbands', 'Energy Vortex']; if (!other(g).some((e) => t.includes(e.c.name)) && !g.table(g.opp, "Horga'hn") && !g.ents((e) => e.c.name === 'Revolving Door' && e.o === g.opp && inPlay(e)).length) g.say(`Your opponent isn’t using ${t.join(', ')}.`); else g.again(g.seat); } },
  'Temporal Rift': { on: ship, onText: 'a ship', play: (g) => { const e = g.ent(g.on); g.fx([e.id, ...g.inside(e.id)], { k: 'away', t: g.end(g.seat, 2), say: 'lost in time' }); g.fx([g.id], { k: 'timer', t: g.end(g.seat, 2), then: 'discard' }); g.put(`on:${e.id}`); } },
  'The Devil': { on: (e) => inPlay(e) && (e.c.name.startsWith('Treaty:') || ["Horga'hn", 'Wind Dancer', 'Ressikan Flute'].includes(e.c.name)), onText: 'a Treaty, a Horga’hn, a Ressikan Flute or a Wind Dancer', play: (g) => g.nullify([g.on]), or: { when: (g) => other(g).some((e) => e.c.name === 'Wind Dancer'), run: counter((g) => other(g).filter((e) => e.c.name === 'Wind Dancer')) } },
  'The Juggler': { play: (g) => g.shuffle(g.ask(g.seat, 'Whose deck is shuffled?', [['them', g.name(g.opp)], ['me', g.name(g.seat)]]) === 'me' ? g.seat : g.opp) },
  'Thine Own Self': { on: (e, h) => mission(e) && ((n) => n > 0 && n < 3)(h.people(`pl:${e.id}:${1 - h.seat}`).length), onText: 'a planet where your opponent has an Away Team of one or two', play: (g) => { const w = g.ents((e) => person(e) && e.z === `pl:${g.on}:${g.opp}`); g.fx(w, { k: 'away', lost: true, say: 'lost until the mission is completed' }); g.put(`at:${g.on}`); } },
  'Transwarp Conduit': { on: ship, onText: 'a ship', play: (g) => g.fx([g.on], { k: 'stat', x: { range: 2 }, t: now }) },
  'Vorgon Raiders': { play: (g) => {
    const v = ['Ajur', 'Boratus'].map((n) => g.ents((e) => e.c.name === n && person(e) && e.o === g.seat)[0]); if (!v[0] || !v[1] || v[0].z !== v[1].z) { g.say('You need Ajur and Boratus together.'); return; } const [x] = g.pick(g.seat, g.ents((e) => e.c.type === 'Artifact' && e.k !== 'seeds' && e.id !== g.id), 'Steal which artifact?'); if (!x) { g.say('There’s no artifact to steal.'); return; } g.drop(v); g.control([x], g.seat, null);
  } },
  'Vulcan Mindmeld': { on: mission, onText: 'a location', play: (g) => { for (const e of g.ents((x) => person(x) && x.loc === g.on && x.o === g.seat && skill(x.c, 'Mindmeld'))) { const [y] = g.pick(g.seat, g.ents((x) => person(x) && x.z === e.z && x.id !== e.id), `Whose skills does ${e.c.name} share?`); if (y) g.fx([e.id], { k: 'skill', add: [...g.skills(y)], t: now, say: `mindmeld with ${g.def(y).name}` }); } } },
  'Vulcan Nerve Pinch': { play: (g) => {
    const b = g.state.battle; if (b?.kind !== 'away') { g.say('It’s played at the start of a personnel battle.'); return; } const my = b.seat === g.seat ? 'a' : 'b', foe = my === 'a' ? 'b' : 'a'; const n = b.rows.map((r) => r[my]).filter((id) => id && g.state.cards[id] && (/Vulcan/.test(g.def(id).species || '') || soong(g.def(id)))).length; if (!n) { g.say('You need a Vulcan or a Soong-type android there.'); return; } g.fx(g.rand(b.rows.map((r) => r[foe]).filter(Boolean), n, 'fall'), { k: 'stasis', t: g.end(g.seat, 1) });
  } },
  Wolf: { play: (g) => {
    const q = g.pending('kill') || g.pending('captive'), e = q && q.ids.map((id) => g.ent(id)).find((x) => skill(x.c, 'Empathy')), ph = g.ents((x) => person(x) && (x.card.fx || []).some((f) => f.by === 'Barclay Transporter Phobia')); if (e) g.spare(e.id); else if (ph.length) g.cure(g.pick(g.seat, ph, 'Cure whom?'), ['Barclay Transporter Phobia']); else g.say('Nobody with Empathy has been selected.');
  } },
  Wormhole: { play: (g) => {
    const two = g.ents((e) => e.c.name === 'Wormhole' && e.id !== g.id && e.k === 'stage'), hand = g.hand(g.seat).filter((id) => g.def(id).name === 'Wormhole'); if (!two.length && !hand.length) { g.say('It takes two Wormholes.'); return; }
    const [s] = g.pick(g.seat, g.ents((e) => ship(e) && e.o === g.seat), 'Which ship goes through?'), [to] = g.pick(g.seat, g.missions((e) => e.id !== g.ent(s).loc), 'Where does it come out?'); g.move([s], `sp:${to}:${g.seat}`); g.drop([two[0]?.id || hand[0]]);
  } },
  'Wrong Door': { play: (g) => {
    const t = other(g).filter((e) => e.c.name === "Q's Tent"), r = g.ents((e) => e.c.name === 'Revolving Door' && inPlay(e)), j = g.state.gateway && g.state.gateway.seat === g.opp ? g.state.gateway : null, how = g.ask(g.seat, 'Wrong Door', [...(j ? [['gate', 'Redirect the Iconian Gateway']] : []), ...(t.length ? [['tent', 'Nullify Q’s Tent']] : []), ...(r.length ? [['door', 'Move a Revolving Door']] : []), ['no', 'Nothing']]);
    if (how === 'gate') { const [to] = g.pick(g.seat, g.missions((e) => e.planet), 'To which planet?'); g.move(j.ids.filter((id) => g.state.cards[id]), `pl:${to}:${g.opp}`); } else if (how === 'tent') g.nullify([t[0].id]); else if (how === 'door') { const [x] = g.pick(g.seat, r, 'Which Revolving Door?'), [to] = g.pick(g.seat, g.ents((e) => inPlay(e) && e.c.type === 'Doorway'), 'To which doorway?'); if (to) { g.unfx([g.ent(x).host], 'closed'); g.fx([to], { k: 'closed', from: x }); g.carry(x, `on:${to}`); } }
  } },
};
