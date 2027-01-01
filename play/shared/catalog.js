// Card facts the game needs, from public/data/cards.json and text.json.

export function makeCatalog(list, text) {
  const byId = new Map();
  for (const c of list) {
    const t = text[c.id] || {};
    byId.set(c.id, {
      ...t,
      id: c.id, name: c.name, set: c.set, type: c.type, aff: c.aff || [], uni: c.uni || '',
      marks: c.icons || [], // symbols that matter in play: Planet, Command, Alternate Universe...
      image: c.image === '' ? '' : c.image || c.id, year: c.year,
    });
  }
  return byId;
}

export const num = (v) => { const m = /^-?\d+/.exec(String(v ?? '')); return m ? Number(m[0]) : 0; };
export const has = (card, mark) => card.marks.includes(mark);

// ---- Skills ----
const SKILLS = ['OFFICER', 'ENGINEER', 'MEDICAL', 'SCIENCE', 'SECURITY', 'CIVILIAN', 'V.I.P.', 'ANIMAL',
  'Acquisition', 'Anthropology', 'Archaeology', 'Astrophysics', 'Barbering', 'Biology', 'Computer Skill', 'Cybernetics',
  'Diplomacy', 'Empathy', 'Exobiology', 'FCA', 'Geology', 'Greed', 'Guramba', 'Honor', 'Law', 'Leadership', 'Mindmeld',
  'Miracle Worker', 'Music', 'Navigation', 'Obsidian Order', 'Orb Experience', 'Physics', 'Resistance', 'Section 31',
  'Smuggling', 'Stellar Cartography', 'Tal Shiar', 'Transporter Skill', 'Treachery', 'Youth', 'Cantankerousness'];
const skillKey = (s) => s.toLowerCase().replace(/^physica$/, 'physics');
const KNOWN = new Map(SKILLS.map((s) => [skillKey(s), s]));
// Two spellings some missions use.
KNOWN.set('engineering', 'ENGINEER'); KNOWN.set('archeology', 'Archaeology');
export const isSkill = (s) => KNOWN.has(skillKey(s));

// "• Physics x2" -> [Physics, 2]. Special skills in sentences aren't counted.
export function skillsOf(card) {
  if (card.skillMap) return card.skillMap; // worked out already, with whatever is affecting them
  const out = new Map();
  const add = (name, n) => out.set(name, (out.get(name) || 0) + n);
  if (card.type !== 'Personnel') return out;
  for (const line of String(card.skills || '').split('\n')) {
    for (const part of line.replace(/^[•\s]+/, '').split(/,\s*/)) {
      const m = /^(.+?)(?:\s*x\s*(\d+|½))?$/i.exec(part.trim());
      const name = m && KNOWN.get(skillKey(m[1]));
      if (name) add(name, m[2] === '½' ? 0.5 : Number(m[2] || 1));
    }
  }
  if (KNOWN.has(skillKey(card.classification || ''))) {
    const c = KNOWN.get(skillKey(card.classification));
    // Dr. Crusher is MEDICAL and has the MEDICAL skill: that's MEDICAL x2.
    add(c, 1);
  }
  return out;
}

// What a group of cards has between them. Pass them through live() first to count what affects them.
export function teamOf(cards) {
  const people = cards.filter((c) => c.type === 'Personnel');
  const skills = new Map();
  for (const p of people) for (const [s, n] of skillsOf(p)) skills.set(s, (skills.get(s) || 0) + n);
  const sum = (k) => people.reduce((a, p) => a + num(p[k]), 0);
  return {
    count: people.length, skills, names: new Set(cards.map((c) => c.name.toLowerCase())),
    aff: new Set(people.flatMap((p) => p.aff)), people, cards,
    integrity: sum('integrity'), cunning: sum('cunning'), strength: sum('strength'),
  };
}

// ---- Mission requirements ----
// "Geology + Integrity>35 OR Data" -> [[Geology, Integrity>35], [Data]]
export function parseRequires(raw) {
  const text = String(raw || '').replace(/STRENGHT/g, 'STRENGTH').replace(/\.$/, '').trim();
  if (!text) return [];
  const group = /^(.*)\(([^()]+)\)(.*)$/.exec(text); // a + (b OR c): spell out both ways
  if (group && / OR /.test(group[2])) return group[2].split(/ OR /).flatMap((o) => parseRequires(`${group[1]}${o}${group[3]}`));
  return text.split(/\s+OR\s+/).map((alt) => alt.split(/\s*\+\s*/).map((s) => s.trim()).filter(Boolean));
}

// true / false, or null when a person has to judge it.
export function meets(term, team) {
  let m = /^(integrity|cunning|strength)\s*([<>])\s*(\d+)$/i.exec(term);
  if (m) { const v = team[m[1].toLowerCase()]; return { ok: m[2] === '>' ? v > Number(m[3]) : v < Number(m[3]), have: v }; }
  m = /^(.+?)(?:\s*x\s*(\d+))?$/i.exec(term);
  const skill = KNOWN.get(skillKey(m[1]));
  if (skill) { const v = team.skills.get(skill) || 0; return { ok: v >= Number(m[2] || 1), have: v }; }
  if (team.names.has(term.toLowerCase())) return { ok: true };
  return { ok: null };
}

export function checkRequires(raw, team) {
  return parseRequires(raw).map((alt) => alt.map((term) => ({ term, ...meets(term, team) })));
}

// ---- Staffing ----
export function staffingOf(ship) {
  return [...String(ship.staffing || '').matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
}

// Can these personnel fly this ship? One person fills one staffing icon.
export function checkStaffing(ship, aboard) {
  const people = aboard.filter((c) => c.type === 'Personnel');
  if (!people.length) return { ok: false, why: 'nobody is aboard' };
  const match = ship.aff.includes('Non-Aligned') || !ship.aff.length || people.some((p) => p.aff.some((a) => ship.aff.includes(a)));
  if (!match) return { ok: false, why: `no ${ship.aff.join('/')} personnel aboard` };
  const fills = (p, need) => (need === 'Staff' ? has(p, 'Staff') || has(p, 'Command') : has(p, need) || p.aff.includes(need));
  const needs = staffingOf(ship);
  const used = new Set();
  const place = (i) => i === needs.length || people.some((p, k) => {
    if (used.has(k) || !fills(p, needs[i])) return false;
    used.add(k);
    if (place(i + 1)) return true;
    used.delete(k);
    return false;
  });
  if (!place(0)) return { ok: false, why: `needs ${needs.join(' + ')}` };
  const words = String(ship.staffing || '').replace(/\[[^\]]+\]/g, '').split(/[,+]/).map((s) => s.trim()).filter(Boolean);
  const team = teamOf(people);
  const lack = words.find((w) => meets(w, team).ok === false);
  return lack ? { ok: false, why: `needs ${lack}` } : { ok: true };
}

// ---- Deck sections ----
export const SECTIONS = ['missions', 'seed', 'draw', 'q', 'tent'];
export const SECTION_NAMES = { missions: 'Missions', seed: 'Seed deck', draw: 'Draw deck', q: 'Q-Continuum side deck', tent: "Q's Tent" };

export function sectionFor(card) {
  if (card.type === 'Mission') return 'missions';
  if (card.type === 'Q card') return 'q';
  if (['Dilemma', 'Artifact', 'Facility', 'Doorway', 'Site'].includes(card.type)) return card.id.startsWith('colony') || card.id.startsWith('devidian-door') ? 'draw' : 'seed';
  return 'draw';
}

export const emptyDeck = () => ({ name: '', cards: Object.fromEntries(SECTIONS.map((s) => [s, {}])) });
export const countOf = (section) => Object.values(section || {}).reduce((a, n) => a + n, 0);

// What stands between this deck and a legal one. Nothing here stops you playing it.
export function checkDeck(deck, catalog) {
  const out = [];
  const n = Object.fromEntries(SECTIONS.map((s) => [s, countOf(deck.cards[s])]));
  const cards = (s) => Object.keys(deck.cards[s] || {}).map((id) => catalog.get(id)).filter(Boolean);
  if (n.missions !== 6) out.push(`Needs exactly 6 missions (has ${n.missions}).`);
  if (n.seed > 30) out.push(`The seed deck can have at most 30 cards (has ${n.seed}).`);
  if (n.draw < 30) out.push(`The draw deck needs at least 30 cards (has ${n.draw}).`);
  const twice = new Map();
  for (const [id, k] of Object.entries(deck.cards.missions || {})) {
    const c = catalog.get(id);
    if (c && !c.uni) twice.set(c.name, (twice.get(c.name) || 0) + k);
  }
  for (const [name, k] of twice) if (k > 1) out.push(`${name} isn't universal, so only one copy can be used.`);
  const all = SECTIONS.flatMap(cards);
  const seeds = cards('seed').map((c) => c.name);
  const facilities = cards('seed').filter((c) => c.type === 'Facility');
  if (!facilities.length) out.push('No outpost in the seed deck: your personnel need somewhere to report.');
  if (all.some((c) => has(c, 'Alternate Universe')) && !seeds.includes('Alternate Universe Door')) out.push('Alternate Universe cards need an Alternate Universe Door in the seed deck.');
  if (n.q && !seeds.includes('Q-Flash')) out.push('The Q-Continuum side deck needs a Q-Flash in the seed deck.');
  if (n.tent && !seeds.includes("Q's Tent")) out.push("The Q's Tent side deck needs a Q's Tent in the seed deck.");
  if (n.tent > 13 || Object.values(deck.cards.tent || {}).some((k) => k > 1)) out.push("Q's Tent holds up to 13 different cards.");
  return out;
}
