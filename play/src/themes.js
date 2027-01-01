// The look of the site: one theme for each show, kept in this browser. The colours and
// shapes are in themes.css.
import { useSyncExternalStore } from 'react';

export const THEMES = {
  tng: { label: 'The Next Generation', short: 'TNG', fonts: ['Antonio:wght@400;600;700', 'Barlow+Semi+Condensed:wght@400;600;700'], swatch: ['#ff9900', '#cc99cc', '#9999ff'] },
  ds9: { label: 'Deep Space Nine', short: 'DS9', fonts: ['Oxanium:wght@400;600;700', 'Chakra+Petch:wght@400;600;700'], swatch: ['#e3ac2c', '#6d424c', '#a4aed7'] },
  voyager: { label: 'Voyager', short: 'Voyager', fonts: ['Jura:wght@400;500;600;700', 'Exo+2:wght@400;600;700'], swatch: ['#62dade', '#4a8aa8', '#f4d35e'] },
};
const KEY = 'stccg-play-theme';
const watchers = new Set();
const loaded = new Set();
let theme = 'tng';
try { const id = localStorage.getItem(KEY); if (Object.hasOwn(THEMES, id)) theme = id; } catch { /* private window */ }

function show() {
  document.documentElement.dataset.theme = theme;
  if (loaded.has(theme)) return;
  loaded.add(theme);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${THEMES[theme].fonts.map((f) => `family=${f}`).join('&')}&display=swap`;
  document.head.append(link);
}
show();

export function setTheme(id) {
  theme = id;
  show();
  try { localStorage.setItem(KEY, id); } catch { /* private window */ }
  for (const w of watchers) w();
}
export const currentTheme = () => theme;
export const useTheme = () => useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, currentTheme);
