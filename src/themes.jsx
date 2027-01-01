// Color themes. Each is a block of CSS variables in themes.css under
// html[data-theme="<id>"]; this file lists them and remembers the choice.
// The first is the default.
import { createContext, useContext, useEffect, useRef, useState } from 'react';

export const THEMES = {
  light: { label: 'Light' },
  dark: { label: 'Dark' },
  tng: { label: 'The Next Generation', font: 'Antonio:wght@400;600;700' },
  ds9: { label: 'Deep Space Nine', font: 'Oxanium:wght@400;600;700' },
  voyager: { label: 'Voyager', font: 'Jura:wght@400;500;600;700&family=Exo 2:wght@400;600;700' },
};

const OPTIONS = ['ds9', 'tng', 'voyager', 'dark', 'light'];
const STORAGE_KEY = 'stccg-theme';

function storedTheme() {
  try {
    const id = localStorage.getItem(STORAGE_KEY);
    return OPTIONS.includes(id) ? id : null;
  } catch {
    return null;
  }
}

const loadedFonts = new Set();
function loadFont(family) {
  if (!family || loadedFonts.has(family)) return;
  loadedFonts.add(family);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}&display=swap`;
  document.head.appendChild(link);
}

export function useTheme() {
  const [theme, setTheme] = useState(() => storedTheme() || OPTIONS[0]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    loadFont(THEMES[theme]?.font);
  }, [theme]);
  const choose = (id) => {
    setTheme(id);
    try { localStorage.setItem(STORAGE_KEY, id); } catch { /* private mode */ }
  };
  return { theme, options: OPTIONS, choose };
}

export const ThemeContext = createContext(null);

// A small "Theme" button; the menu lists the themes, the current one checked.
export function ThemePicker() {
  const ctx = useContext(ThemeContext);
  const ref = useRef(null);
  useEffect(() => {
    const closeOutside = (e) => {
      if (ref.current?.open && !ref.current.contains(e.target)) ref.current.open = false;
    };
    document.addEventListener('click', closeOutside);
    return () => document.removeEventListener('click', closeOutside);
  }, []);
  if (!ctx) return null;
  return (
    <details className="theme-picker" ref={ref}>
      <summary title={`Theme: ${THEMES[ctx.theme].label}`}>Theme</summary>
      <div className="theme-menu" role="menu">
        {ctx.options.map((id) => (
          <button
            key={id}
            type="button"
            role="menuitemradio"
            aria-checked={id === ctx.theme}
            className={id === ctx.theme ? 'current' : ''}
            onClick={() => { ctx.choose(id); ref.current.open = false; }}
          >
            <span className="check" aria-hidden="true">{id === ctx.theme ? '✓' : ''}</span>
            {THEMES[id].label}
          </button>
        ))}
      </div>
    </details>
  );
}
