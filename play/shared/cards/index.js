// What every card in Premiere, Alternate Universe and Q-Continuum does, by name.
// Cards in later sets aren't here yet: they're played by hand, as all of these still can be.
import { DILEMMAS } from './dilemmas.js';
import { EQUIPMENT, EVENTS } from './events.js';
import { INTERRUPTS } from './interrupts.js';
import { ARTIFACTS, BASES, DOORS, PEOPLE, PLACES, Q_CARDS, SHIPS } from './others.js';

export const CARDS = { ...PEOPLE, ...SHIPS, ...PLACES, ...BASES, ...DOORS, ...Q_CARDS, ...ARTIFACTS, ...EQUIPMENT, ...EVENTS, ...INTERRUPTS, ...DILEMMAS };
export const spec = (c) => (c && Object.hasOwn(CARDS, c.name) ? CARDS[c.name] : null);
