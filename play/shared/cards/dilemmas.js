// What each dilemma does to the crew or Away Team facing it. `face` works out the
// consequences through g (see guide.js); nothing happens until a player agrees.
// How it leaves the team:
//   g.pass()  overcome: discarded, points scored      g.over()  discarded, no points, carry on
//   g.stay()  can't get past: stays, team stopped     g.halt()  discarded, team stopped
//   g.put(z)  the card goes somewhere else, carry on
import { android, attributes, female, male, skill, total, unique } from './facts.js';

const gate = (req) => ({ face: (g) => (g.need(req) ? g.pass() : g.stay()) });
// Overcome with these, or else this happens and it's discarded.
const unless = (req, worst) => ({ face: (g) => { if (g.need(req)) return g.pass(); worst(g); return g.over(); } });
const killRandom = (n = 1) => (g) => g.kill(g.rand(g.crew, n, 'dies'));
const theyKill = (n = 1) => (g) => g.kill(g.pick(g.opp, g.crew, n === 1 ? 'Choose who dies' : `Choose ${n} who die`, n));
const even = (e) => Math.abs(attributes(e.c)[1]) % 2 === 0;
const top = (list, f) => { const best = Math.max(...list.map(f)); return list.filter((e) => f(e) === best); };
const love = (is, word) => ({ face: (g) => {
  const far = g.furthestPlanet(), them = g.crew.filter((e) => is(e.c));
  if (!them.length) { g.say(`No ${word} here.`); return g.over(); }
  const who = g.rand(them, 1, `runs off with a lover`);
  if (far && far !== g.loc) { g.move(who, `pl:${far}:${g.seat}`); } else g.say('There’s no other planet to run off to.');
  return g.over();
} });

export const DILEMMAS = {
  'Alien Abduction': { face: (g) => {
    if (g.need('Leadership x3')) return g.pass();
    g.fx(g.pick(g.seat, top(g.crew, (e) => attributes(e.c)[1]), 'Who is taken? (Most CUNNING)'), { k: 'captive', cure: 'Leadership x3', solved: true });
    return g.over();
  } },
  'Alien Labyrinth': gate('Tricorder OR ENGINEER x2'),
  'Alien Parasites': { face: (g) => {
    if (g.need('INTEGRITY>32')) return g.pass();
    const [ship] = g.pick(g.seat, g.ents((e) => e.c.type === 'Ship' && e.o === g.seat && e.loc === g.loc), 'Which ship do they beam back to?');
    if (!ship) { g.say('There’s no ship here to beam back to.'); return g.halt(); }
    g.move(g.crew, `on:${ship}`);
    g.control([ship, ...g.aboard(ship).map((e) => e.id), ...g.crew.map((e) => e.id)], g.opp, { w: 'end', seat: null, n: 1 }, true);
    return g.halt(false);
  } },
  'Anaphasic Organism': { face: (g) => {
    const them = g.crew.filter((e) => female(e.c));
    if (!them.length || g.need('SECURITY + MEDICAL')) { if (!them.length) g.say('No women in the Away Team.'); return g.pass(); }
    g.drop(g.pick(g.seat, top(them, (e) => total(e.c)), 'Who resigns? (Highest total attributes)'));
    return g.over();
  } },
  'Ancient Computer': gate('Computer Skill x2 OR SCIENCE x3 OR ENGINEER x3'),
  'Android Nightmares': { face: (g) => {
    if (!g.crew.some((e) => android(e.c)) || g.need('Empathy OR Dr. Noonian Soong OR Dr. Soong')) return g.pass();
    g.kill(g.rand(g.crew.filter((e) => !android(e.c)), g.table(g.seat, 'Interphasic Plasma Creatures') ? 3 : 1, 'dies'));
    return g.over();
  } },
  Archer: unless('SECURITY + MEDICAL', (g) => g.kill(g.pick(g.seat, top(g.crew, (e) => total(e.c)), 'Who is shot? (Highest total attributes)'))),
  'Armus - Skin of Evil': { face: (g) => { g.kill(g.rand(g.crew, 1, 'dies')); return g.over(); } },
  "Barclay's Protomorphosis Disease": unless('MEDICAL + SCIENCE + SECURITY', (g) => g.kill(g.crew.filter((e) => !android(e.c)))),
  'Bendii Syndrome': {
    face: (g) => {
      const them = g.crew.filter((e) => skill(e.c, 'Youth') && /Vulcan/.test(e.c.species || ''));
      if (!them.length || g.crew.some((e) => e.c.name === 'Sakkath')) { g.say('No Vulcan with Youth to infect.'); return g.over(); }
      const [x] = g.pick(g.opp, them, 'Choose the Vulcan with Youth who has it');
      return g.put(`on:${x}`);
    },
    mod: (s, t, h) => t.c.type === 'Personnel' && s.host && t.o === h.state.cards[s.host]?.o && t.z === h.state.cards[s.host].z && { s: { integrity: -2 } },
    scored: (g) => { const e = g.holder(); if (e && g.scorer === e.o) { g.kill([e.id]); g.drop([g.id]); } },
  },
  'Birth of "Junior"': {
    face: (g) => { if (g.need('ENGINEER x3')) return g.pass(); g.fx([g.id], { k: 'timer', cure: 'ENGINEER x3', drop: true, count: 0 }); return g.put(`on:${g.ship}`); },
    mod: (s, t) => t.id === s.host && { s: { range: -(s.card.n || 0) } },
    tick: { at: 'end', whose: 'host', run: (g) => { const e = g.holder(); if (!e) return; g.count(g.id, 1); if (e.c.range <= 1) { g.say('Its RANGE has run out.'); g.wreck(e.id); } } },
  },
  'Borg Ship': {
    face: (g) => { g.say('It stays here as a ship: WEAPONS 24, SHIELDS 24. It attacks everything, and moves at the end of every turn.'); g.put(`at:${g.loc}`); return g.halt(false); },
    tick: { at: 'end', whose: 'any', run: (g) => {
      const to = g.borgStep();
      if (to) g.move([g.id], `at:${to}`); else { g.say('It leaves the end of the spaceline.'); g.drop([g.id]); return; }
      if (g.calmBorg()) { g.say('Hugh holds off its attack this turn.'); return; }
      const them = g.ents((e) => ['Ship', 'Facility'].includes(e.c.type) && e.loc === to && e.k !== 'seeds' && e.k !== 'on');
      for (const e of them) { const s = Number(e.c.shields) || 0, w = g.borgWeapons(); if (w > s * 2 || (w > s && e.card.dmg)) g.wreck(e.id); else if (w > s) g.damage(e.id); }
      g.kill(g.ents((e) => e.c.type === 'Personnel' && e.k === 'pl' && e.loc === to));
    } },
  },
  'Cardassian Trap': { face: (g) => {
    if (g.need('Empathy')) return g.pass();
    const who = g.rand(g.crew.filter((e) => unique(e.c) && !e.c.aff.includes('Cardassian') && !/Cardassian/.test(e.c.species || '')), 1, 'is captured');
    if (!who.length) { g.say('Nobody here can be taken.'); return g.over(); }
    g.captive(who, g.opp);
    return g.put(`table:${g.opp}`);
  } },
  Chalnoth: unless('SECURITY x3 OR STRENGTH>40', theyKill()),
  'Chinese Finger Puzzle': { face: (g) => {
    const them = g.crew.filter((e) => android(e.c));
    if (!them.length) { g.say('No android here.'); return g.over(); }
    g.stop(them, them.length);
    return g.halt();
  } },
  'Coalescent Organism': {
    face: (g) => {
      if (g.need('Exobiology')) return g.pass();
      const [x] = g.rand(g.crew, 1, 'is infected');
      if (!x) return g.over();
      g.fx([g.id], { k: 'timer', t: g.end(g.seat, 1), then: 'coalesce' });
      return g.put(`on:${x}`);
    },
    due: (g) => {
      const e = g.holder();
      if (!e) { g.drop([g.id]); return; }
      const others = g.ents((x) => x.c.type === 'Personnel' && x.z === e.z && x.id !== e.id);
      g.kill([e.id]);
      if (!others.length) return;
      const [next] = g.rand(others, 1, 'catches it');
      g.fx([g.id], { k: 'timer', t: g.end(g.state.cards[next].o, 1), then: 'coalesce' });
      g.carry(g.id, `on:${next}`);
    },
  },
  Conundrum: unless('INTEGRITY>40', (g) => {
    const [x] = g.pick(g.seat, g.ents((e) => e.c.type === 'Ship' && e.o === g.opp), 'Which enemy ship must it chase?');
    if (x) g.fx([g.ship], { k: 'orders', say: `chase and attack ${g.def(x).name}`, chase: x }); else g.say('There’s no ship to chase.');
  }),
  'Cosmic String Fragment': unless('Astrophysics OR ENGINEER OR Navigation', (g) => g.wreck(g.ship)),
  'Crystalline Entity': { face: (g) => {
    if (g.ship ? g.sure('SHIELDS over 6', Number(g.live(g.ship).shields) > 6) || g.need('Music') : g.need('SCIENCE + MEDICAL')) return g.pass();
    g.kill(g.crew);
    return g.over();
  } },
  Cytherians: {
    face: (g) => { const to = g.farEnd(); g.say(`The ship must head for ${g.def(to).name} and do nothing else.`); g.fx([g.id], { k: 'timer', reach: to }); g.fx([g.ship], { k: 'orders', say: `go to ${g.def(to).name}`, to, from: g.id }); g.put(`on:${g.ship}`); return g.halt(false); },
    reached: (g) => { const e = g.holder(); g.score(e.o, 15); g.unfx([e.id], 'orders'); g.drop([g.id]); },
  },
  'Edo Probe': { face: (g) => {
    if (g.ask(g.seat, 'Abandon the attempt, or carry on?', [['quit', 'Abandon it'], ['on', 'Carry on, and lose 10 points if it fails this turn']]) === 'quit') { g.shut(g.loc, g.seat); return g.stay(); }
    g.stake(-10);
    return g.over();
  } },
  'El-Adrel Creature': { face: (g) => {
    const order = [...g.crew].sort((a, b) => b.c.strength - a.c.strength);
    if (!order.length) return g.over();
    const cut = attributes(order[Math.min(1, order.length - 1)].c)[2], sure = order.filter((e) => attributes(e.c)[2] > cut), tied = order.filter((e) => attributes(e.c)[2] === cut);
    const two = [...sure.map((e) => e.id), ...g.pick(g.seat, tied, 'Who else is attacked? (Strongest two)', Math.min(2, order.length) - sure.length)];
    const s = two.reduce((n, id) => n + attributes(g.live(id))[2], 0);
    if (g.sure(`Combined STRENGTH over 16 (${s})`, s > 16)) return g.pass();
    g.kill(g.rand(two, 1, 'dies'));
    return g.over();
  } },
  'Empathic Echo': { face: (g) => {
    const them = g.crew.filter((e) => skill(e.c, 'Empathy'));
    if (!them.length || g.need('SECURITY + MEDICAL')) { if (!them.length) g.say('Nobody here has Empathy.'); return g.pass(); }
    g.kill(g.rand(them, 1, 'dies'));
    return g.over();
  } },
  "Female's Love Interest": love(female, 'women'),
  'Ferengi Attack': { face: (g) => {
    const n = g.team.cunning + g.team.strength;
    if (g.sure(`CUNNING + STRENGTH over 68 (${n})`, n > 68) || g.need('Greed')) return g.pass();
    theyKill()(g);
    return g.over();
  } },
  Firestorm: { face: (g) => {
    if (g.sure('Thermal Deflectors', g.table(g.seat, 'Thermal Deflectors'))) return g.pass();
    g.kill(g.crew.filter((e) => attributes(e.c)[0] < 5));
    return g.over();
  } },
  'Frame of Mind': { face: (g) => {
    const [x] = g.rand(g.crew, 1, 'loses their mind');
    if (!x) return g.over();
    const own = [...g.skills(x)].map(([s]) => s);
    const keep = own.length <= 2 ? own : g.choose(g.opp, 'Which two skills are left?', own, 2);
    g.fx([x], { k: 'ident', aff: ['Non-Aligned'], set: { integrity: 3, cunning: 3, strength: 3 }, only: keep, cure: 'Empathy x3' });
    return g.over();
  } },
  'Gravitic Mine': unless('SCIENCE + Navigation', (g) => g.damage(g.ship)),
  'Hidden Entrance': gate('Geordi La Forge OR ENGINEER + CUNNING>32'),
  'Hologram Ruse': gate('INTEGRITY>30 + CUNNING>30'),
  'Hunter Gangs': { face: (g) => {
    const two = g.rand(g.crew, 2, 'are chased');
    for (const id of two) g.say(`${g.def(id).name}: CUNNING ${attributes(g.live(id))[1]}, ${even({ c: g.live(id) }) ? 'escapes' : 'caught'}.`);
    g.kill(two.filter((id) => !even({ c: g.live(id) })));
    return g.over();
  } },
  'Hyper-Aging': { face: (g) => {
    if (g.need('SCIENCE + MEDICAL x2')) return g.pass();
    g.fx(g.crew, { k: 'timer', t: g.end(g.seat, 3), then: 'kill', cure: 'SCIENCE + MEDICAL x2', say: 'dies' });
    g.fx(g.crew, { k: 'hold', only: 'beam', t: g.end(g.seat, 3), cure: 'SCIENCE + MEDICAL x2', say: 'quarantined' });
    return g.over();
  } },
  'Iconian Computer Weapon': unless('SCIENCE', (g) => {
    const lose = g.hand(g.seat).filter((id) => g.def(id).type !== 'Personnel');
    g.drop(lose); g.draw(g.seat, lose.length);
  }),
  'Impassable Door': gate('Computer Skill'),
  'Interphasic Plasma Creatures': {
    face: (g) => (g.need('SCIENCE x2 OR Mindmeld') ? g.pass() : g.put(`table:${g.seat}`)),
    mod: (s, t, h) => t.c.type === 'Personnel' && `table:${t.o}` === s.z && !(h.state.zones[t.z] || []).some((id) => h.def(id)?.name === 'I.P. Scanner' && h.state.cards[id].up) && { s: { strength: -2 } },
  },
  'Ktarian Game': {
    face: (g) => { if (g.need('CUNNING>30 OR android')) return g.pass(); const who = g.rand(g.crew, 1, 'is hooked'); g.fx(who, { k: 'off', from: g.id }); return g.put(`on:${g.ship}`); },
    cure: 'CUNNING>30 OR android OR Robin Lefler',
    tick: { at: 'start', whose: 'host', run: (g) => { const e = g.holder(); if (e) g.fx(g.rand(g.aboard(e.id).filter((x) => !(x.card.fx || []).some((f) => f.k === 'off')), 1, 'is hooked'), { k: 'off', from: g.id }); } },
  },
  "Male's Love Interest": { face: (g) => { if (g.crew.some((e) => e.c.name === 'Kareen Brianon')) { g.say('Kareen Brianon nullifies it.'); return g.over(); } return love(male, 'men').face(g); } },
  'Malfunctioning Door': { face: (g) => {
    const four = g.crew.map((e) => attributes(e.c)[2]).sort((a, b) => b - a).slice(0, 4).reduce((a, b) => a + b, 0);
    return g.need('Soong-type Android') || g.sure(`STRENGTH over 27 from four people (${four})`, four > 27) ? g.pass() : g.stay();
  } },
  'Maman Picard': { face: (g) => {
    if (!g.ship || !g.live(g.ship).aff.includes('Federation')) { g.say('Not a Federation ship.'); return g.over(); }
    const ends = g.ends(), to = g.ask(g.opp, 'Which end does the ship go to?', ends.map((id) => [id, g.def(id).name]));
    g.move([g.ship], `sp:${to}:${g.seat}`);
    return to === g.loc ? g.over() : g.halt(false);
  } },
  'Matriarchal Society': { face: (g) => (g.sure('Two women', g.crew.filter((e) => female(e.c)).length >= 2) ? g.pass() : g.stay()) },
  'Menthar Booby Trap': { face: (g) => {
    if (!g.need('MEDICAL')) g.kill(g.rand(g.crew, 1, 'dies'));
    if (!g.need('ENGINEER x2')) g.fx([g.ship], { k: 'hold', cure: 'ENGINEER x2' });
    return g.over();
  } },
  'Microbiotic Colony': unless('SCIENCE + ENGINEER + OFFICER', (g) => g.damage(g.ship)),
  Microvirus: unless('MEDICAL + SECURITY', theyKill()),
  Nagilum: unless('Diplomacy x3 OR STRENGTH>40', (g) => killRandom(Math.floor(g.crew.length / 2))(g)),
  Nanites: unless('SCIENCE x2 OR Diplomacy', (g) => g.damage(g.ship)),
  Nausicaans: unless('STRENGTH>44', killRandom()),
  'Nitrium Metal Parasites': { face: (g) => {
    if (g.need('SCIENCE x2 OR ENGINEER x2')) return g.pass();
    g.fx([g.id], { k: 'timer', t: g.end(g.seat, 2), then: 'wreck', cure: 'SCIENCE x2 OR ENGINEER x2', drop: true });
    return g.put(`on:${g.ship}`);
  } },
  'Null Space': unless('Navigation x2', (g) => g.damage(g.ship)),
  'Outpost Raid': { face: (g) => {
    const mine = g.ents((e) => e.c.type === 'Facility' && /outpost/i.test(e.c.name) && e.o === g.seat && e.loc === g.loc).length;
    if (!mine) return g.need('STRENGTH>18') ? g.pass() : g.stay();
    if (g.need('STRENGTH>81')) return g.pass();
    theyKill(2)(g);
    return g.over();
  } },
  'Parallel Romance': { face: (g) => {
    const m = g.crew.filter((e) => male(e.c)), f = g.crew.filter((e) => female(e.c));
    if (!m.length || !f.length) { g.say('It takes a man and a woman.'); return g.over(); }
    const two = [...g.rand(m, 1, 'falls in love'), ...g.rand(f, 1, 'falls in love')];
    g.stop(two, 2);
    g.fx(two, { k: 'stat', s: { strength: -2 }, t: g.end(g.seat, 2) });
    return g.over();
  } },
  'Phased Matter': { face: (g) => {
    if (g.need('ENGINEER + SCIENCE') || g.crew.length < 2) return g.pass();
    const all = g.crew.map((e) => e.id), few = g.pick(g.seat, g.crew, 'Who is in the smaller team? They’re the only ones who can beam up', Math.floor((all.length - 1) / 2) || 1, { upTo: true });
    g.fx(all.filter((id) => !few.includes(id)), { k: 'hold', only: 'beam', cure: 'ENGINEER + SCIENCE', say: 'phased' });
    return g.over();
  } },
  'Portal Guard': { face: (g) => {
    if (g.sure('Someone with CUNNING over 7', g.crew.some((e) => attributes(e.c)[1] > 7)) || g.need('Honor')) return g.pass();
    return fleeOrDie(g, g.crew.map((e) => e.id), 'They must beam up or die');
  } },
  'Punishment Zone': { face: (g) => {
    const [x] = g.rand(g.crew, 1, 'is condemned');
    if (!x) return g.over();
    const n = g.live(x).aff.includes('Federation') ? 10 : 5;
    const ship = g.ents((e) => e.c.type === 'Ship' && e.o === g.seat && e.loc === g.loc && e.k === 'sp');
    if (ship.length && g.ask(g.seat, `${g.def(x).name} is condemned to die`, [['die', 'Let them die'], ['up', `Beam them up and lose ${n} points`]]) === 'up') { const [s] = g.pick(g.seat, ship, 'To which ship?'); g.move([x], `on:${s}`); g.score(g.seat, -n); } else g.kill([x]);
    return g.over();
  } },
  Q: { q: true, face: (g) => {
    if (g.crew.some((e) => e.c.name === 'Mortal Q')) { g.say('Mortal Q sees it off.'); return g.pass(); }
    if (g.need('Leadership x2 + INTEGRITY>60')) { g.drop(g.seedsLeft().filter((id) => g.def(id).type === 'Dilemma')); return g.pass(); }
    g.say('Your opponent may rearrange the spaceline: drag the missions while this is showing.');
    g.free(g.opp);
    return g.over();
  } },
  "Q's Vicious Animal Things": { q: true, face: (g) => {
    const s = g.team.strength;
    if (g.sure(`STRENGTH between 22 and 55 (${s})`, s > 22 && s < 55)) return g.pass();
    g.kill(g.rand(g.crew, 1, 'dies'));
    const [to] = g.pick(g.opp, g.missions((e) => e.planet && e.card.solved === undefined && e.id !== g.loc), 'Seed it again under which planet?');
    return to ? g.put(`seeds:${to}`) : g.over();
  } },
  'Quantum Singularity Lifeforms': { face: (g) => {
    if (!g.ents((e) => e.c.type === 'Ship' && e.loc === g.loc && e.c.aff.includes('Romulan')).length) { g.say('No Romulan ship here.'); return g.over(); }
    g.fx(g.ents((e) => ['Ship', 'Personnel'].includes(e.c.type) && e.loc === g.loc), { k: 'stasis', fresh: 'ENGINEER' });
    return g.halt(false);
  } },
  'Radioactive Garbage Scow': {
    face: (g) => { g.put(`at:${g.loc}`); return g.halt(); },
    stops: { attempt: (s, loc) => s.loc === loc && 'the mission can’t be attempted while it’s here.' },
    use: { label: 'Tow it away', who: 'any', run: (g) => {
      const tugs = g.ents((e) => e.c.type === 'Ship' && e.o === g.seat && e.loc === g.loc && e.k === 'sp' && /tractor beam/i.test(e.c.equipment || '') && g.crewHas(e.id, 'ENGINEER x2'));
      if (!tugs.length) { g.say('It takes a ship here with a tractor beam and 2 ENGINEER aboard.'); return; }
      const [ship] = g.pick(g.seat, tugs, 'Which ship tows it?'), [to] = g.pick(g.seat, g.missions((e) => e.id !== g.loc && g.inRange(ship, e.id)), 'Tow it where?');
      if (to) { g.fly(ship, to); g.carry(g.id, `at:${to}`); } else g.say('Nowhere is in range.');
    } },
  },
  Rascals: { face: (g) => {
    const who = g.rand(g.crew.filter((e) => unique(e.c)), 4, 'turn into children');
    g.fx(who, { k: 'skill', set: { strength: 2 }, lose: 'first', add: [['Youth']], cure: 'MEDICAL x2 + Biology' });
    return g.over();
  } },
  'Rebel Encounter': { face: (g) => {
    if (g.need('STRENGTH>44')) return g.pass();
    const gear = g.gear();
    if (gear.length && g.ask(g.seat, 'Bribe the rebels with Equipment?', [['yes', 'Bribe them'], ['no', 'Refuse']]) === 'yes') { g.drop(g.pick(g.seat, gear, 'Which Equipment?')); return g.pass(); }
    g.kill(g.rand(g.crew, 1, 'dies'));
    return g.over();
  } },
  'REM Fatigue Hallucinations': { face: (g) => {
    if (g.need('MEDICAL x3')) return g.pass();
    g.fx(g.crew, { k: 'timer', t: g.end(g.seat, 3), then: 'kill', cure: 'MEDICAL x3', home: true, say: 'dies' });
    return g.over();
  } },
  'Royale Casino: Blackjack': { byHand: 'Play a game of blackjack with the CUNNING of cards in your hands, then say who won.', face: (g) => {
    const w = g.crew.some((e) => e.c.name === 'Mickey D.') ? 'me' : g.ask(g.seat, 'Play blackjack with CUNNING numbers from your hands. Who won?', [['me', 'I did'], ['them', 'They did'], ['tie', 'A tie']]);
    if (w !== 'tie') { g.score(g.seat, w === 'me' ? 5 : -5); g.score(g.opp, w === 'me' ? -5 : 5); }
    return g.over();
  } },
  'Royale Casino: Craps': { face: (g) => {
    if (g.crew.some((e) => e.c.name === 'Mickey D.')) { g.score(g.seat, 7); return g.over(); }
    const mine = g.hand(g.seat).filter((id) => g.def(id).type === 'Personnel');
    if (!mine.length) { g.say('No personnel in hand to show.'); g.score(g.opp, 7); return g.over(); }
    const [x] = g.pick(g.seat, mine, 'Show a personnel from your hand'), n = attributes(g.def(x))[1];
    g.show([x]);
    const win = n === 7 || n === 11 || g.ask(g.opp, `They show CUNNING ${n}. Can you match it from your hand?`, [['yes', `Yes, I have CUNNING ${n}`], ['no', 'No']]) === 'no';
    g.score(win ? g.seat : g.opp, 7);
    return g.over();
  } },
  Sarjenka: { face: (g) => {
    if (g.ask(g.seat, 'Help Sarjenka?', [['yes', 'Help: +5, and everyone here is stopped'], ['no', 'Ignore her']]) === 'no') return g.over();
    g.stop(g.ents((e) => e.c.type === 'Personnel' && e.loc === g.loc && e.k === 'pl' && e.o === g.seat), 0);
    return g.pass(true);
  } },
  'Security Precautions': gate('Jenice Manheim OR android OR phaser OR disruptor OR SECURITY x3'),
  'Shaka, When the Walls Fell': { face: (g) => (g.sure('Dathon', g.crew.some((e) => e.c.name === 'Dathon')) || g.need('Diplomacy x2 + CUNNING>30') ? g.pass() : g.stay()) },
  'System-Wide Cascade Failure': { face: (g) => {
    const them = g.crew.filter((e) => android(e.c));
    if (!them.length || g.need('Dr. Noonian Soong OR Dr. Soong OR Ira Graves')) return g.pass();
    g.fx(g.pick(g.seat, them, 'Which android fails?'), { k: 'timer', t: { w: 'end', seat: null, n: 1 }, then: 'kill', say: 'dies' });
    return g.over();
  } },
  'Tarellian Plague Ship': { face: (g) => {
    if (g.solvedPlague()) { g.say('Plague Planet was solved, so it’s overcome without points.'); return g.over(); }
    const docs = g.crew.filter((e) => skill(e.c, 'MEDICAL'));
    if (docs.length && g.ask(g.seat, 'Does a MEDICAL beam over to the Tarellians for good?', [['yes', 'Yes, one goes'], ['no', 'No, everyone dies']]) === 'yes') { g.drop(g.pick(g.seat, docs, 'Who goes?')); return g.pass(); }
    g.kill(g.crew);
    return g.over();
  } },
  'Temporal Causality Loop': { face: (g) => {
    if (g.need('SCIENCE + CUNNING>35')) return g.pass();
    g.say('Undo the last two actions of this turn by hand if they still matter. The turn ends.');
    g.endTurn();
    return g.halt();
  } },
  'The Gatherers': { face: (g) => {
    if (g.need('Marouk OR INTEGRITY>36')) return g.pass();
    g.drop(g.gear());
    g.drop(g.rand(g.hand(g.seat), 1, 'is lost from hand', { hidden: true }));
    return g.over();
  } },
  'The Higher... The Fewer': { face: (g) => { g.score(g.seat, -g.crew.length); return g.over(); } },
  'The Sheliak': {
    face: (g) => { g.fx([g.id], { k: 'timer', reach: g.loc }); return g.put(`at:${g.farFrom(g.loc)}`); },
    tick: { at: 'end', whose: 'any', run: (g) => {
      const goal = (g.card.fx || []).find((f) => f.reach)?.reach, to = goal && g.walk(g.loc, goal, 6);
      if (!to) return;
      if (to !== g.loc) g.move([g.id], `at:${to}`);
      if (to !== goal) return;
      for (const e of g.ents((x) => x.c.type === 'Facility' && x.loc === goal && x.k !== 'seeds')) g.wreck(e.id);
      g.kill(g.ents((x) => x.c.type === 'Personnel' && x.loc === goal && x.k === 'pl'));
      g.worth(goal, 0);
      g.drop([g.id]);
    } },
  },
  'Thought Fire': { face: (g) => {
    if (!g.table(g.seat, 'The Traveler: Transcendence')) { g.say('The Traveler: Transcendence isn’t affecting them.'); return g.over(); }
    if (g.sure('Thermal Deflectors', g.table(g.seat, 'Thermal Deflectors')) || g.need('Empathy')) return g.pass();
    g.kill(g.crew.filter((e) => attributes(e.c)[0] + attributes(e.c)[1] < 12));
    return g.over();
  } },
  'Tsiolkovsky Infection': {
    face: (g) => { if (g.need('MEDICAL x3')) return g.pass(); return g.put(`on:${g.ship}`); },
    cure: 'MEDICAL x3',
    mod: (s, t) => t.c.type === 'Personnel' && s.host && t.z === `on:${s.host}` && { lose: 'first' },
  },
  'Two-Dimensional Creatures': {
    face: (g) => (g.need('SCIENCE + ENGINEER') ? g.pass() : g.put(`on:${g.ship}`)),
    cure: 'SCIENCE + ENGINEER',
    mod: (s, t) => t.c.type === 'Personnel' && s.host && t.z === `on:${s.host}` && skill(t.c, 'Empathy') > 0 && { lose: 'all', off: true },
    hold: (s, m) => m.id === s.host && m.type === 'Ship' && 'it can’t move until SCIENCE and ENGINEER are aboard.',
  },
  'Wind Dancer': { face: (g) => (g.need('Lwaxanna Troi OR Youth OR Music') || g.sure('Someone with STRENGTH over 9', g.crew.some((e) => attributes(e.c)[2] > 9)) ? g.pass() : g.stay()) },
  Worshiper: { face: (g) => {
    const n = (s) => g.team.skills.get(s) || 0;
    if (g.sure(`More Greed (${n('Greed')}) than Honor (${n('Honor')})`, n('Greed') > n('Honor'))) return g.pass();
    if (g.need('Anthropology') || g.sure('Edo Vessel', g.ents((e) => e.c.name === 'Edo Vessel' && e.loc === g.loc && e.o === g.seat).length > 0)) return g.over();
    return g.halt();
  } },
  Yuta: { face: (g) => {
    const m = g.crew.find((e) => e.c.name === 'Marouk');
    if (m) { g.say('Marouk nullifies it.'); g.score(g.seat, 3); return g.over(); }
    const x = g.num(g.opp, 'Choose a number. Someone with INTEGRITY + CUNNING − STRENGTH equal to it is killed', -10, 40), of = (e) => { const [i, c, s] = attributes(e.c); return i + c - s; };
    const them = g.crew.filter((e) => of(e) === x);
    if (!them.length) g.say(`Nobody here makes ${x}.`); else g.drop(g.rand(them, 1, 'is found first'));
    return g.over();
  } },
  Zaldan: { face: (g) => {
    const them = g.crew.filter((e) => skill(e.c, 'Diplomacy'));
    if (g.need('Treachery x2 OR disruptor OR Wesley Crusher OR Exobiology') || !them.length) return g.pass();
    g.kill(g.rand(them, 2, 'die'));
    return g.over();
  } },
};

// Beam up, or die here.
function fleeOrDie(g, ids, text) {
  const ships = g.ents((e) => e.c.type === 'Ship' && e.o === g.seat && e.loc === g.loc && e.k === 'sp');
  if (!ships.length) { g.say('There’s no ship here to beam up to.'); g.kill(ids); return g.stay(); }
  if (g.ask(g.seat, text, [['up', 'Beam up'], ['die', 'Stay and die']]) === 'up') { const [s] = g.pick(g.seat, ships, 'To which ship?'); g.move(ids, `on:${s}`); } else g.kill(ids);
  return g.stay();
}
