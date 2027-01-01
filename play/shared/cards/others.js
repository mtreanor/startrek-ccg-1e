// Artifacts, doorways, Q cards, missions, ships and personnel with special skills.
// Artifacts take effect when they're played or earned; Q cards are faced, like dilemmas.
// `helps` works when its player solves a mission; `when` lists other moments.
import { android, attributes, au, female, klingon, male, skill, unique } from './facts.js';

const inPlay = (e) => e.k !== 'seeds' && e.k !== 'stage';
const person = (e) => e.c.type === 'Personnel' && inPlay(e), ship = (e) => e.c.type === 'Ship' && inPlay(e), mission = (e) => e.c.type === 'Mission';
const now = { w: 'end', seat: null, n: 1 };
const other = (g) => g.ents((e) => e.k === 'stage' && e.id !== g.id);
const here = (s, t) => t.c.type === 'Personnel' && t.z === s.z;
const num = (v) => Number(v) || 0;
const nulls = (names) => ({ nulls: names });
const nullify = (f, none = 'There’s nothing for it to nullify.') => (g) => { const [x] = g.pick(g.seat, f(g), 'Nullify which card?'); if (x) g.nullify([x]); else g.say(none); };
const flash = true; // on the table until the next Q-Flash

export const ARTIFACTS = {
  'Betazoid Gift Box': { now: true, play: (g) => { g.toHand(g.pick(g.seat, g.pile('deck', g.seat), 'Choose three cards for your hand', 3)); g.shuffle(g.seat); } },
  'Blade of Tkon': { now: true, play: (g) => { const [x] = g.pick(g.seat, g.missions((e) => e.planet), 'Move which planet?'), [to] = g.pick(g.seat, g.missions((e) => e.id !== x), 'To the right of which mission?'); if (to) g.shift(x, to); } },
  "Data's Head": { mod: (s, t) => t.id === s.host && t.c.type === 'Ship' && { s: { range: 2, weapons: 2, shields: 2 } } },
  'Gift of the Tormentor': { now: true, play: (g) => { if (g.state.score[g.seat] === 0) g.score(g.seat, 100); else g.say('Your score isn’t zero.'); } },
  "Horga'hn": { play: (g) => g.say('You take double turns from now on.') },
  'Iconian Gateway': { on: (e) => mission(e) && e.planet, onText: 'a planet', use: { label: 'Step through', who: 'any', run: (g) => {
    const p = g.ents((e) => ['Personnel', 'Equipment'].includes(e.c.type) && e.o === g.seat && e.z === `pl:${g.loc}:${g.seat}` && !e.card.stop); if (!p.length) { g.say('You have nobody here.'); return; }
    const who = g.pick(g.seat, p, 'Who goes through?', 99, { upTo: true }), [to] = g.pick(g.seat, g.missions((e) => e.planet && e.id !== g.loc), 'To which planet?'); if (to) g.move(who, `pl:${to}:${g.seat}`); g.gateway(who);
  } } },
  'Interphase Generator': nulls(['Chalnoth', 'Archer', 'Rebel Encounter', 'Impassable Door', 'Phased Matter', 'Crystalline Entity', 'Armus - Skin of Evil', 'Nausicaans']),
  'Kurlan Naiskos': { on: ship, onText: 'a ship', mod: (s, t, h) => { if (t.id !== s.host) return null; const p = h.people(`on:${t.id}`), has = (k) => p.some((c) => c.classification === k); return ['OFFICER', 'ENGINEER', 'MEDICAL', 'SCIENCE', 'SECURITY', 'CIVILIAN', 'V.I.P.'].every(has) && { x: { range: 3, weapons: 3, shields: 3 } }; } },
  'Ophidian Cane': { play: (g) => g.say('It lets three cards through the Devidian Door, doubles Devidian Foragers, or doubles Empathic Touch. Do that by hand.') },
  'Receptacle Stones': { on: (e, h) => ship(e) && e.o !== h.seat, onText: 'an opponent’s ship', now: true, play: (g) => g.fx([g.on], { k: 'mark', shares: g.seat, t: now, say: 'shares the space dilemmas you face this turn' }) },
  'Ressikan Flute': { play: (g) => g.say('Its points count for as long as it’s in play.'), worth: (s, h) => { const n = Object.values(h.state.cards).filter((x) => x.o === s.o && x.up && /^(pl|on|sp)/.test(x.z) && skill(h.catalog.get(x.c), 'Music')).length; return 5 * (h.anywhere('Jenice Manheim') ? Math.min(4, n) : n); } },
  "Samuel Clemens' Pocketwatch": { play: (g) => { g.draw(g.seat, 1); g.say('Your next turn’s card draw happens now.'); g.skipDraw(g.seat); } },
  'Thought Maker': { play: (g) => { g.look(`deck:${g.opp}`, 0, true); g.say('Look for about ten seconds and put them in any order: drag cards within the window.'); } },
  'Time Travel Pod': { on: ship, onText: 'a ship', play: (g) => { if (g.ents((e) => e.c.name === 'Berlingoff Rasmussen' && person(e) && e.loc === g.ent(g.on).loc && e.o === g.opp).length) { g.say('Berlingoff Rasmussen may nullify it here.'); } const n = g.num(g.seat, 'Return after how many of your turns?', 1, 5); g.fx([g.on, ...g.inside(g.on)], { k: 'away', t: g.endOf(g.seat, n), say: 'travelling in time' }); } },
  'Tox Uthat': { play: (g) => { const s = g.ents((e) => e.c.name === 'Supernova'); if (g.card.z === 'stage') { if (s.length) g.nullify([s[0].id]); else g.say('There’s no Supernova to prevent.'); } } },
  'Varon-T Disruptor': { mod: (s, t) => here(s, t) && t.o === s.o && { x: { strength: 2 } } },
  'Vulcan Stone of Gol': { on: (e, h) => mission(e) && [0, 1].some((s) => h.people(`pl:${e.id}:${s}`).length), onText: 'a planet with an Away Team', now: true, play: (g) => {
    const s = [0, 1].filter((k) => g.ents((e) => e.z === `pl:${g.on}:${k}`).length), who = s.length > 1 ? (g.ask(g.seat, 'Whose Away Team?', s.map((k) => [String(k), g.name(k)])) === '1' ? 1 : 0) : s[0]; g.kill(g.ents((e) => person(e) && e.z === `pl:${g.on}:${who}` && !skill(e.c, 'Youth') && !(attributes(e.c)[1] > 7)));
  } },
};

export const DOORS = {
  'Alternate Universe Door': { play: (g) => {
    if (g.card.z !== 'stage') return; const r = g.ents((e) => ['Revolving Door', 'Subspace Schism', 'Temporal Rift', 'Door-Net'].includes(e.c.name) && e.id !== g.id), nets = g.ents((e) => e.c.name === 'Q-Net');
    const how = g.ask(g.seat, 'Alternate Universe Door', [['open', 'Open it: keep it on the table'], ...(r.length ? [['null', 'Nullify a door card or Temporal Rift']] : []), ...(nets.length ? [['net', 'Let one ship through a Q-Net']] : [])]);
    if (how === 'open') g.put(`table:${g.seat}`); else if (how === 'null') { const [x] = g.pick(g.seat, r, 'Nullify which?'); g.nullify([x]); if (g.def(x).name === 'Temporal Rift') g.toHand([g.id]); } else { const [x] = g.pick(g.seat, g.ents((e) => ship(e) && e.o === g.seat), 'Which ship?'); g.fx([x], { k: 'mark', pass: 'Q-Net', t: now, say: 'may pass a Q-Net' }); }
  } },
  'Devidian Door': { play: (g) => {
    if (g.ents((e) => e.c.name === 'Samuel Clemens' && person(e)).length) g.say('Samuel Clemens may leave play now and score. Use his card.');
    if ((g.state.owes || []).some((o) => o.seat === g.seat)) { g.owe(g.seat, false); g.out([g.id]); g.say('The debt to the Devidian Door is paid.'); } else g.say('To play a card “from the future”, choose “Say Devidian Door” from More, then show this next turn.');
  } },
  "Manheim's Dimensional Door": { on: (e) => mission(e) && e.planet, onText: 'a planet', use: { label: 'Manheim Effect: suspend a card', who: 'any', run: (g) => {
    const l = g.state.played; if (!l || l.seat === g.seat || !g.state.cards[l.id]) { g.say('Your opponent hasn’t just played a card.'); return; } const m = g.hand(g.seat).filter((id) => g.def(id).name === g.def(l.id).name); if (!m.length) { g.say('You don’t have a matching card in hand.'); return; } g.show(m.slice(0, 1)); g.toHand([l.id]); g.replay(g.opp);
  } } },
  'Q-Flash': { face: (g) => { g.flash(g.crew.length); return g.over(); }, play: (g) => { if (g.card.z === 'stage') nullify((x) => x.ents((e) => x.isQ(e.c) && e.id !== x.id && e.c.name !== "Q's Planet" && (inPlay(e) || e.k === 'stage')))(g); } },
  "Q's Tent": { play: (g) => {
    if (g.card.z !== 'stage') return; const t = g.pile('tent', g.seat); if (!t.length) { if (!g.anywhere("Q's Tent")) { g.put(`table:${g.seat}`); return; } g.say('Your tent is empty.'); return; }
    const how = g.ask(g.seat, 'Take a card from the tent', [['pick', 'Your choice: the doorway is discarded'], ['rand', 'At random: the doorway goes on top of your deck']]), x = how === 'pick' ? g.pick(g.seat, t, 'Take which card?') : g.rand(t, 1, 'comes out of the tent', { hidden: true });
    g.show(x); g.toHand(x); g.skipDraw(g.seat); if (how === 'rand') g.toDeck([g.id], 'top');
  } },
};

const until = (more = {}) => ({ flash, face: (g) => g.put(`table:${g.seat}`), ...more });
export const Q_CARDS = {
  'Aldebaran Serpent': { face: (g) => { const low = Math.min(...g.crew.flatMap((e) => attributes(e.c))); if (g.sure(`More people (${g.crew.length}) than the lowest attribute (${low})`, g.crew.length > low)) return g.pass(); g.put(`at:${g.loc}`); g.shut(g.loc, g.seat); g.afterFlash('stop'); } },
  "Amanda's Parents": until(), 'Trust Me': until(), 'Military Privilege': until({ mod: (s, t) => t.c.type === 'Personnel' && t.c.aff.some((a) => ['Federation', 'Non-Aligned'].includes(a)) && (t.c.classification === 'OFFICER' ? { cls: 'CIVILIAN' } : t.c.classification === 'CIVILIAN' && { cls: 'OFFICER' }) }),
  'Anti-Matter Pod': { on: (e) => mission(e) && e.space, onText: 'a space mission', tick: { at: 'fly', run: (g) => { if (g.trip.to !== g.loc) return; if (g.crewHas(g.trip.id, 'Transporter Skill')) { g.nullify([g.id]); return; } if (!g.crewHas(g.trip.id, 'Navigation x3') && !g.crewHas(g.trip.id, 'Sonya Gomez')) g.damage(g.trip.id); g.drop([g.id]); } }, face: (g) => g.put(`at:${g.loc}`) },
  'Are These Truly Your Friends, Brother?': { face: (g) => {
    const d = g.pile('discard', g.seat); if (d.length <= g.crew.length) { g.say('Not enough cards in the discard pile.'); return g.over(); } const [x] = g.rand(d, 1, 'is examined'), p = /\d+/.test(g.def(x).points || '') ? num(/-?\d+/.exec(g.def(x).points)[0]) : 0; if (p) { g.score(g.opp, p); g.out([x]); } else g.out([x]); return g.over();
  } },
  Canar: { face: (g) => {
    const f = g.ents((e) => person(e) && female(e.c)), m = g.ents((e) => person(e) && male(e.c)); if (!f.length || !m.length) { g.say('It takes a woman and a man in play.'); return g.over(); } const [a] = g.pick(g.opp, f, 'Choose a woman'), [b] = g.pick(g.opp, m.filter((e) => e.loc !== g.ent(a).loc), 'Choose a man somewhere else'); if (!b) return g.over(); g.fx([a], { k: 'mark', with: b, say: `lost if ever with ${g.def(b).name}` }); g.fx([b], { k: 'mark', with: a, say: `lost if ever with ${g.def(a).name}` }); return g.put(`on:${a}`);
  } },
  'Door-Net': { flash, face: (g) => { const [d] = g.pick(g.seat, g.ents((e) => e.c.type === 'Doorway' && e.o === g.seat && inPlay(e)), 'Close which of your doorways?'); if (!d) return g.over(); g.fx([d], { k: 'closed', from: g.id, flash }); return g.put(`on:${d}`); } },
  'Dr. Q, Medicine Entity': { face: (g) => { const [x] = g.pick(g.opp, g.ents((e) => e.c.type === 'Event' && e.o === g.seat && e.loc), 'Which event is the problem?'); if (!x) { g.say('You have no events on the spaceline.'); return g.over(); } const e = g.ent(x), to = e.host ? g.ents((t) => t.c.type === g.def(e.host).type && inPlay(t) && t.loc && t.loc !== e.loc).map((t) => `on:${t.id}`) : g.missions((m) => m.id !== e.loc && (m.planet || !g.ent(e.loc).planet)).map((m) => `at:${m.id}`); if (to.length) g.carry(x, g.place(g.opp, 'Move it where?', to)); return g.over(); } },
  Frigid: { flash: false, face: (g) => g.put(`table:${g.seat}`), use: { label: 'Freeze a SECURITY (they just played an interrupt)', who: 'opp', run: (g) => { const [x] = g.pick(g.seat, g.ents((e) => person(e) && e.o === g.opp && skill(e.c, 'SECURITY')), 'Freeze whom?'); if (x) { g.fx([x], { k: 'stasis', flash }); g.drop([g.id]); } else g.say('They have no SECURITY in play.'); } } },
  'Go Back Whence Thou Camest': { face: (g) => {
    const n = g.team.integrity; if (g.sure(`INTEGRITY between 10 and 50 (${n})`, n > 10 && n < 50)) return g.pass(); const s = g.ents((e) => ship(e) && e.o === g.seat && e.loc === g.loc), o = g.ents((e) => e.c.type === 'Facility' && e.o === g.seat && inPlay(e)); if (!s.length || !o.length || g.ask(g.opp, 'Send one of their ships home at the end of the turn?', [['yes', 'Yes'], ['no', 'No']]) === 'no') return g.over(); const [a] = g.pick(g.opp, s, 'Which ship?'), [b] = g.pick(g.opp, o, 'To which outpost?'); g.fx([a], { k: 'timer', t: now, then: 'home', home: b, say: 'sent home' }); return g.over();
  } },
  'Guilty - Provisionally': { face: (g) => { const w = g.rand(g.crew, 1, 'is on trial'); if (!w.length) return g.over(); if (g.ask(g.seat, `How does ${g.def(w[0]).name} plead?`, [['g', '“Guilty, provisionally”'], ['n', 'Say nothing: they’re killed']]) === 'n') g.kill(w); else g.fx([g.id], { k: 'mark', say: `${g.name(g.opp)} may cancel your next battle` }); return g.ops.some((o) => o.op === 'kill') ? g.over() : g.put(`table:${g.seat}`); } },
  'His Honor, The High Sheriff of Nottingham': { face: (g) => {
    const c = g.ents((e) => e.z === `table:${g.seat}` && e.c.type === 'Personnel'); if (!c.length) { g.say('You hold no captives.'); return g.over(); } if (g.ask(g.seat, 'You hold captives', [['pay', 'Lose 5 points'], ['free', 'Return one to this location']]) === 'pay') { g.score(g.seat, -5); return g.over(); }
    const [x] = g.pick(g.seat, c, 'Return whom?'); g.unfx([x], 'captive'); if (g.ent(g.loc).planet) g.move([x], `pl:${g.loc}:${g.ent(x).o}`); else g.say('Put them aboard one of their ships here.'); const s = g.hand(g.opp).filter((id) => skill(g.def(id), 'SECURITY')); if (s.length && g.ask(g.opp, 'Show SECURITY to capture two of theirs?', [['yes', 'Show one'], ['no', 'No']]) === 'yes') { g.show(s.slice(0, 1)); g.captive(g.rand(g.crew, 2, 'are captured'), g.opp); } return g.over();
  } },
  'Incoming Message - The Continuum': { face: (g) => { if (g.ask(g.opp, 'End this Q-Flash now and seed it again elsewhere?', [['yes', 'End it'], ['no', 'Carry on']]) === 'no') return g.over(); g.flashEnd(g.pick(g.opp, g.missions((e) => e.id !== g.loc && e.card.solved === undefined), 'Seed Q-Flash under which mission?')[0]); return g.over(); } },
  'Into the Breach': until({ play: (g) => intoBreach(g), face: (g) => { intoBreach(g); return g.put(`table:${g.seat}`); } }),
  'Jealous Amanda': { face: (g) => g.put(`table:${g.seat}`) },
  'Lemon-Aid': { face: (g) => { if (g.state.score[g.seat] - g.state.score[g.opp] >= 20) g.score(g.opp, 5); return g.over(); } },
  'Mandarin Bailiff': { face: (g) => { const w = g.rand(g.crew, 1, 'is arrested'); if (!w.length) return g.over(); const n = (String(g.def(w[0]).skills || '').match(/•/g) || []).length || 1; if (g.ask(g.seat, `${g.def(w[0]).name} is under arrest. Post bail?`, [['pay', `Pay ${n} ${n === 1 ? 'point' : 'points'}`], ['no', 'Let them be taken']]) === 'pay') { g.score(g.seat, -n); g.score(g.opp, n); } else g.captive(w, g.opp); return g.over(); } },
  'Penalty Box': { face: (g) => { const o = g.ents((e) => e.c.name === 'Penalty Box' && inPlay(e))[0], w = g.rand(g.crew, 1, 'goes in the Penalty Box'); if (o) { g.out(g.inside(o.id)); if (w.length) { g.fx(w, { k: 'away', from: o.id }); g.carry(w[0], `on:${o.id}`); } return g.over(); } if (w.length) { g.fx(w, { k: 'away', from: g.id }); g.put(`table:${g.seat}`); g.carry(w[0], `on:${g.id}`); return undefined; } return g.over(); } },
  'Pla-Net': { face: (g) => { const next = g.seedsLeft().at(-1); if (!next) { g.say('There are no more seed cards here.'); return g.over(); } if (g.ask(g.seat, 'Nullify the next seed card here?', [['yes', 'Nullify it, and lose 5 points'], ['no', 'Face it: lose 5 points if it stops anyone']]) === 'yes') { g.drop([next]); g.score(g.seat, -5); } else g.today('planet'); return g.over(); } },
  'Scottish Setter': { flash, face: (g) => { if (g.need('ANIMAL')) return g.pass(); const [x] = g.rand(g.crew, 1, 'becomes an ANIMAL'); if (!x) return g.over(); return g.put(`on:${x}`); }, mod: (s, t) => t.id === s.host && { cls: 'ANIMAL' } },
  'Subsection Q, Paragraph 10': { face: (g) => { for (const s of [0, 1]) { const n = g.hand(s).length - 10; if (n > 0) g.score(s, -n); } return g.over(); } },
  'The Higher... The Q-er': { face: (g) => { if (g.need('CIVILIAN')) return g.pass(); const n = g.crew.filter((e) => e.c.marks.includes('Command')).length; if (n) g.more(n); return g.over(); } },
  'The Issue Is Patriotism': { face: (g) => { g.today('patriot'); g.say('You must start a battle now, where there are opposing ships or Away Teams. Stopped cards can fight, and no leader is needed.'); return g.over(); } },
  'The Naked Truth': { face: (g) => { const p = g.hand(g.opp).filter((id) => g.def(id).type === 'Personnel' && unique(g.def(id))); if (!p.length || g.ask(g.opp, 'Report a unique personnel to their crew as a guest?', [['yes', 'Yes'], ['no', 'No']]) === 'no') return g.over(); const x = g.pick(g.opp, p, 'Report whom?'); g.move(x, g.grp); g.control(x, g.seat, null); g.stop(x, 0); return g.over(); } },
  'Tijuana Crass': { face: (g) => g.put(`table:${g.seat}`) },
  'Wesley Gets the Point': { face: (g) => { const w = g.ents((e) => e.c.name === 'Wesley Crusher' && person(e) && e.o === g.seat && (e.k === 'pl' || e.z === g.grp)); if (w.length) { g.score(g.seat, 1); g.kill([w[0].id]); } return g.over(); } },
  "Where's Guinan?": { face: (g) => { const w = g.crew.filter((e) => /El-Aurian/.test((e.c.species || '').replace('‑', '-')) || ['Guinan', 'Madam Guinan'].includes(e.c.name)); if (!w.length) { g.say('Guinan isn’t here.'); return g.over(); } const [to] = g.pick(g.opp, g.missions((e) => e.planet), 'Send her to which planet?'); if (to) g.move(w, `pl:${to}:${g.seat}`); return g.over(); } },
  'You Will in Time': { face: (g) => { if ((g.state.attempt?.began ?? g.crew.length) !== 1) { g.say('The attempt began with more than one person.'); return g.over(); } const [x] = g.pick(g.opp, g.ents((e) => person(e) && e.o === g.seat && unique(e.c)), 'Put which of their unique personnel in stasis?'); if (x) g.fx([x], { k: 'stasis', say: 'until they do what’s asked' }); return g.over(); } },
};
function intoBreach(g) { g.drop(g.ents((e) => e.c.name === 'Warp Core Breach')); for (const e of g.ents((x) => x.card.dmg && x.c.name !== 'Borg Ship')) g.fix(e.id); }

export const PLACES = {
  Nebula: { stops: { attack: (s, loc, h) => s.id === loc && !h.state.today?.[`scan:${loc}`] && 'Scan has to be played before a battle can start here.' } },
  'Paxan "Wormhole"': { use: { label: 'Send a ship away', who: 'any', once: 'turn', run: (g) => { const s = g.ents((e) => ship(e) && e.o === g.opp && e.loc === g.id && !g.aboard(e.id).some((x) => android(x.c))); const [x] = g.pick(g.seat, s, 'Which ship?'), [to] = x ? g.pick(g.seat, g.missions((e) => e.id !== g.id), 'To where?') : []; if (to) g.move([x], `sp:${to}:${g.opp}`); else g.say('No opponent’s ship here without an android.'); } } },
  'Qualor II Rendezvous': { mod: (s, t) => t.c.type === 'Personnel' && t.k === 'pl' && t.loc === s.id && s.card.solved === undefined && !t.c.aff.includes('Non-Aligned') && { lose: 'all', off: true }, hold: (s, m) => m.type === 'Personnel' && m.surface && !m.down && m.fromLoc === s.id && s.card.solved === undefined && !m.c.aff.includes('Non-Aligned') && 'they’re in stasis until the mission is solved.' },
  'Quash Conspiracy': { hold: (s, m) => m.how === 'beam' && m.toLoc === s.id && m.shipToShip && 'no ship-to-ship beaming here.' },
  Reunion: { points: (g) => { const n = ['Miracle Worker', 'Cantankerousness', 'Spock'].filter((r) => g.has(r)).length; return n >= 3 ? 40 : 15; } },
  'FGC-47 Research': {}, // X is part of the requirement, which is checked as printed
  'Plague Planet': {}, 'Samaritan Snare': {}, 'Tarchannen Study': {}, Space: {}, "Q's Planet": {}, 'Investigate Legend': { scored: (g) => g.count(g.id, g.card.n ? -1 : 1), stops: { attempt: (s, loc) => s.id === loc && s.card.n > 0 && 'it’s cloaked until someone scores points.' } },
};

export const SHIPS = {
  'U.S.S. Enterprise-C': { enters: (g) => g.damage(g.id), anywhere: true },
  'U.S.S. Stargazer': { from: 'discard', use: { label: 'Take it from the discard pile', once: 'game', where: 'discard', run: (g) => g.toHand([g.id]) } },
  "I.K.C. T'Ong": { atEnd: true }, "T'Pau": { atPlace: 'Qualor II Rendezvous' },
  'Zalkonian Vessel': { tick: { at: 'end', whose: 'mine', run: (g) => g.kill(g.ents((e) => e.c.name === 'John Doe' && e.loc === g.loc && person(e) && !(g.state.zones[`on:${e.id}`] || []).some((id) => g.def(id).name === 'Transfiguration'))) } },
  Gomtuu: {}, 'Edo Vessel': {},
};

const may = (names, more) => ({ nulls: names, ...more });
const dig = { use: { label: 'Destroy all but 3 seed cards here', once: 'game', run: (g) => { const s = g.state.zones[`seeds:${g.loc}`] || [], me = g.me(); const rest = (g.state.zones[me.z] || []).filter((id) => id !== g.id && g.def(id)?.type === 'Personnel'); if (me.k !== 'pl' || rest.length !== 1 || !skill(g.live(rest[0]), 'Archaeology')) { g.say('They have to be on a planet, alone with one person who has Archaeology.'); return; } if (s.length <= 3) { g.say('There are no more than three here.'); return; } g.drop(g.rand(s, s.length - 3, 'are destroyed', { hidden: true })); } } };
const bonus = (name, n) => ({ helps: (g) => { if (g.mission.name === name) g.score(g.seat, n); } });
export const PEOPLE = {
  "K'mtar": { mod: (s, t, h) => t.id === s.id && h.people(s.z).some((c) => c.name === 'Alexander Rozhenko') && { s: { integrity: 5, cunning: 5, strength: 5 } } },
  Targ: { mod: (s, t) => here(s, t) && klingon(t.c) && t.c.name !== 'Targ' && { s: { strength: 1 } }, use: { label: 'Nullify Rogue Borg here', run: nullify((g) => g.ents((e) => e.c.name === 'Rogue Borg Mercenaries' && (e.k === 'stage' || `on:${e.host}` === g.card.z))) } },
  Ajur: dig, Boratus: dig,
  'Berlingoff Rasmussen': { use: { label: 'Nullify Time Travel Pod', run: (g) => { const t = other(g).filter((e) => e.c.name === 'Time Travel Pod'); if (!t.length) { g.say('Time Travel Pod isn’t being played.'); return; } g.nullify([t[0].id]); g.drop([g.id]); } } },
  Dathon: may(['Shaka, When the Walls Fell', 'El-Adrel Creature']),
  Lakanta: { mod: (s, t) => here(s, t) && t.c.name === 'Wesley Crusher' && { s: { integrity: 4, cunning: 4, strength: 4 } } },
  'Mickey D.': {}, "D'Tan": { mod: (s, t) => here(s, t) && t.c.aff.includes('Romulan') && !skill(t.c, 'Treachery') && { s: { integrity: 1 } } },
  'Major Rakal': { sides: true, mod: (s, t) => t.id === s.id && s.card.n > 0 && { aff: ['Federation'], only: ['Empathy', 'Diplomacy'], s: { integrity: 4, cunning: -1 } }, use: { label: 'Change sides (Romulan or Federation)', run: (g) => { g.count(g.id, g.card.n ? -1 : 1); } } },
  'Stefan DeSeve': { sides: true, mod: (s, t) => t.id === s.id && s.card.n > 0 && { aff: ['Federation'], only: ['OFFICER', 'Treachery'], s: { integrity: -1 } }, use: { label: 'Change sides (Romulan or Federation)', run: (g) => { g.count(g.id, g.card.n ? -1 : 1); } } },
  'Juliana Tainer': { use: { label: 'Use as an android', once: 'game', run: (g) => { g.fx([g.id], { k: 'stat', s: { cunning: 4, strength: 4 } }); g.stop([g.id], 0); } } },
  'Katherine Pulaski': {}, "Keiko O'Brien": { mod: (s, t, h) => t.id === s.id && h.people(s.z).some((c) => c.name === "Miles O'Brien") && { s: { integrity: 2, cunning: 2, strength: 2 } } },
  Lal: { enters: (g) => { const all = [...new Set(g.ents((e) => person(e) && e.z === g.card.z && e.id !== g.id).flatMap((e) => [...g.skills(e.id)].map(([s]) => s)))]; if (all.length) g.fx([g.id], { k: 'skill', add: g.choose(g.seat, 'Which two skills does Lal learn?', all, 2).map((s) => [s]) }); } },
  'Mirasta Yale': { worth: () => 5 },
  Mordock: { solves: (g) => g.score(g.seat, 5) }, // the engine takes these points back if their player ever battles
  'Mr. Homn': may(['Empathic Echo']), Rager: bonus('Explore Dyson Sphere', 5), Timicin: bonus('Test Mission', 10),
  'Robin Lefler': { mod: (s, t) => here(s, t) && t.c.name === 'Wesley Crusher' && { s: { cunning: 2 } }, nulls: ['Ktarian Game'] },
  Sakkath: may(['Bendii Syndrome']), 'Sonya Gomez': {}, 'Paul Rice': {}, Zon: may(['Nausicaans']), 'Kareen Brianon': may(["Male's Love Interest"]),
  'Mortal Q': { nulls: ['Q'] },
  "K'chiQ": { enters: (g) => skillFor(g), tick: { at: 'start', whose: 'mine', run: (g) => { if (g.ask(g.seat, 'Change K’chiQ’s extra skill?', [['no', 'Keep it'], ['yes', 'Change it']]) === 'yes') { g.unfx([g.id], 'skill'); skillFor(g); } } } },
  "K'nera": { fallen: (g) => g.score(g.card.o, 5 * g.dead.filter((c) => ['Korris', 'Konmel'].includes(c.name)).length) },
  Kahlest: { mod: (s, t) => here(s, t) && klingon(t.c) && skill(t.c, 'Honor') > 0 && { s: { strength: 2 } } },
  "Data's Body": {}, 'Tasha Yar-Alternate': { mod: (s, t) => here(s, t) && t.o === s.o && t.c.aff.some((a) => ['Federation', 'Non-Aligned'].includes(a)) && { s: { strength: 2 } } },
  'Ira Graves': { mod: (s, t, h) => t.id === s.id && h.anywhere('Kareen Brianon') && { add: [['Treachery'], ['Biology']] } },
  'Jenice Manheim': { mod: (s, t, h) => { if (!here(s, t) || t.o !== s.o || !male(t.c)) return null; const men = (h.state.zones[s.z] || []).filter((id) => male(h.def(id) || {})), paul = men.find((id) => h.def(id).name === 'Paul Manheim'); const n = t.c.name === 'Paul Manheim' ? 4 : !paul && men[0] === t.id ? 2 : 0; return n && { s: { integrity: n, cunning: n, strength: n } }; } },
  'John Doe': {}, 'Kova Tholl': { fallen: (g) => { if (g.dead.some((c) => c.name === 'Kova Tholl') && !g.struckBack) g.score(g.card.o, num(g.c.points) || 5); } },
  'Madam Guinan': { use: { label: 'Nullify an Alternate Universe card here', once: 'game', run: nullify((g) => g.ents((e) => au(e.c) && ['Interrupt', 'Event', 'Dilemma'].includes(e.c.type) && (e.k === 'stage' || e.loc === g.loc))) } },
  Madred: {}, Marouk: {}, 'Paul Manheim': { use: { label: 'Nullify Manheim’s Dimensional Door', run: nullify((g) => g.ents((e) => e.c.name === "Manheim's Dimensional Door" && e.loc === g.loc)) } },
  'Samuel Clemens': { use: { label: 'Leave through the Devidian Door', once: 'game', run: (g) => { if (!other(g).some((e) => e.c.name === 'Devidian Door')) { g.say('The Devidian Door isn’t being shown.'); return; } g.score(g.seat, num(g.c.points) || 5); g.drop([g.id]); } } },
  'Soong-type Android': { enters: (g) => { const cls = g.ask(g.seat, 'Its classification', ['OFFICER', 'ENGINEER', 'MEDICAL', 'SCIENCE', 'SECURITY', 'CIVILIAN', 'V.I.P.'].map((x) => [x, x])), s = g.ask(g.seat, 'Its gender', [['Female', 'Female'], ['Male', 'Male']]); g.fx([g.id], { k: 'ident', cls, gender: s }); } },
  Tarmin: { use: { label: 'Glance at a side deck', once: 'game', run: (g) => { const p = ['qdeck', 'tent'].flatMap((k) => [0, 1].map((s) => `${k}:${s}`)).filter((z) => (g.state.zones[z] || []).length); if (!p.length) { g.say('There are no side decks.'); return; } g.look(g.ask(g.seat, 'Which side deck?', p.map((z) => [z, `${g.name(Number(z.slice(-1)))}’s ${z.startsWith('q') ? 'Q-Continuum' : 'Q’s Tent'}`]))); } } },
  'Ves Alkar': { mod: (s, t, h) => t.id === s.id && h.people(s.z).some((c) => female(c) && skill(c, 'Empathy')) && { add: [['Diplomacy', 2]] } },
};
function skillFor(g) { const [x] = g.choose(g.seat, 'Which extra skill?', g.allSkills(), 1); g.fx([g.id], { k: 'skill', add: [[x]] }); }

export const BASES = {
  Colony: { tick: { at: 'start', whose: 'any', run: (g) => { const z = (s) => g.ents((e) => person(e) && e.z === `pl:${g.loc}:${s}`); if (z(g.opp2).length || !z(g.turn).length) return; g.score(g.turn, z(g.turn).reduce((n, e) => n + (e.c.classification === 'CIVILIAN' ? 2 : 1), 0)); } } },
};
