// What the cards' texts ask about that isn't printed as a skill or an icon.
import { skillsOf } from '../catalog.js';

const WOMEN = new Set(`Alynna Nechayev|Alyssa Ogawa|Beverly Crusher|Beverly Picard|Calloway|Deanna Troi|Dr. Leah Brahms|Leah Brahms|Dr. Selar|Fleet Admiral Shanthi|Giusti|Gibson|Hannah Bates|Jenna D'Sora|K'Ehleyr|Kareel Odan|Linda Larson|Lwaxanna Troi|McKnight|Neela Daren|Norah Satie|Ro Laren|Shelby|Sito Jaxa|T'Pan|Taitt|Tasha Yar|Tasha Yar-Alternate|Toby Russell|Vash|B'Etor|Ba'el|Kurak|Lursa|Vekma|Amarie|Etana Jol|Ishara Yar|Ocett|Vekor|Jera|Sela|Selok|Taris|Toreth|Varel|Rachel Garrett|Major Rakal|Ajur|Juliana Tainer|T'Shanik|Jenice Manheim|Marouk|Katherine Pulaski|Lal|Mirasta Yale|Rager|Robin Lefler|Sonya Gomez|K'chiQ|Kahlest|Keiko O'Brien|Kareen Brianon|Madam Guinan`.split('|'));
// Neither, or chosen by the player when it reports.
const NEITHER = new Set(['Exocomp', 'Soren', 'Soong-type Android', "Data's Body", 'Targ']);

export const female = (c) => c.type === 'Personnel' && (c.gender ? c.gender === 'Female' : WOMEN.has(c.name));
export const male = (c) => c.type === 'Personnel' && (c.gender ? c.gender === 'Male' : !WOMEN.has(c.name) && !NEITHER.has(c.name));
export const species = (c, name) => String(c.species || '').includes(name);
export const android = (c) => species(c, 'Android');
export const soong = (c) => ['Data', 'Lal', 'Juliana Tainer', "Data's Body", 'Soong-type Android', 'Lore'].includes(c.name);
export const klingon = (c) => species(c, 'Klingon') || (c.type === 'Personnel' && c.aff.includes('Klingon'));
export const hologram = (c) => c.marks.includes('Hologram');
export const au = (c) => c.marks.includes('Alternate Universe');
export const skill = (c, name) => skillsOf(c).get(name) || 0;
export const unique = (c) => !c.uni;
export const leader = (c) => c.classification === 'OFFICER' || skill(c, 'OFFICER') > 0 || skill(c, 'Leadership') > 0;
export const tractor = (c) => /tractor beam/i.test(c.equipment || '');
export const cloaks = (c) => /cloaking device/i.test(c.equipment || '');
export const attributes = (c) => ['integrity', 'cunning', 'strength'].map((k) => Number(/^-?\d+/.exec(String(c[k] ?? ''))?.[0] || 0));
export const total = (c) => attributes(c).reduce((a, b) => a + b, 0);
// Marked [Q] in the texts: cards with Q's own icon, or about Q.
export const isQ = (c) => c.type === 'Q card' || ['Q', "Q's Vicious Animal Things", 'Q-Net', 'Q2', 'Q-Flash', "Q's Planet", 'Drag Net', 'Mortal Q', 'I Am Not a Merry Man!'].includes(c.name);
// Commanded, or served aboard as captain, from the ships' and people's lore.
const CAPTAINS = { 'U.S.S. Enterprise': ['Jean-Luc Picard', 'William T. Riker'], 'U.S.S. Phoenix': ['Benjamin Maxwell'], 'U.S.S. Sutherland': ['Data'], "I.K.C. Hegh'ta": ['Kurn'], 'I.K.C. Pagh': ['Kargan'], "I.K.C. Qu'Vat": ['Torak'], 'I.K.C. Bortas': ['Gowron'], 'Mercenary Ship': ['Baran'], Devoras: ['Mendak'], Haakona: ['Taris'], Khazara: ['Toreth'], 'Future Enterprise': ['William T. Riker'], 'U.S.S. Enterprise-C': ['Rachel Garrett'], Gomtuu: ['Tam Elbrun'], Tama: ['Dathon'], Decius: ['Commander Tomalak', 'Tomalak'], 'U.S.S. Stargazer': ['Jean-Luc Picard'], "I.K.C. Maht-H'a": ["Nu'Daq"], Terix: ['Sirol'] };
export const captains = (ship) => CAPTAINS[ship.name] || [];
