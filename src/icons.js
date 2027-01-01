// The symbols printed on cards. data/icons.json has their names and where the
// pictures come from; public/icons/ has the pictures.
import icons from '../data/icons.json' with { type: 'json' };

export const iconSlug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Typed rather than pictured: they print in the text's own color, like on a card.
export const TYPED = { Universal: '❖', Enigma: '✶' };
export const isIcon = (name) => Object.hasOwn(icons, name);
export const iconUrl = (name) => `${import.meta.env?.BASE_URL ?? '/'}icons/${iconSlug(name)}.png`;
