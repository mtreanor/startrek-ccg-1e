import { Words } from '../../src/Symbol.jsx';
import { Link } from './api.jsx';
import { THEMES, setTheme, useTheme } from './themes.js';

export function Header({ here, children }) {
  return (
    <header className="head">
      <Link to="/" className="brand"><img src="/enterprise-d.png" alt="" width="44" height="44" /><h1>Star Trek CCG</h1></Link>
      <nav><Link to="/" aria-current={here === 'home' ? 'page' : undefined}>Games</Link><Link to="/decks" aria-current={here === 'decks' ? 'page' : undefined}>Decks</Link></nav>
      {children || <ThemePicker />}
    </header>
  );
}

function ThemePicker() {
  const now = useTheme();
  return (
    <div className="themes" role="radiogroup" aria-label="Theme">
      {Object.entries(THEMES).map(([id, t]) => <button key={id} type="button" role="radio" aria-checked={id === now} title={t.label} onClick={() => setTheme(id)}><i aria-hidden="true">{t.swatch.map((c) => <b key={c} style={{ background: c }} />)}</i>{t.short}</button>)}
    </div>
  );
}

export function ago(when) {
  const mins = Math.round((Date.now() - when) / 60000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} minutes ago`;
  if (mins < 48 * 60) { const h = Math.round(mins / 60); return h === 1 ? 'an hour ago' : `${h} hours ago`; }
  return new Date(when).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

// What a card says, for reading.
export function CardWords({ card }) {
  const stats = card.type === 'Personnel' ? [['Integrity', card.integrity], ['Cunning', card.cunning], ['Strength', card.strength]]
    : [['Range', card.range], ['Weapons', card.weapons], ['Shields', card.shields], ['Span', card.span], ['Points', card.points]];
  return (
    <div className="words">
      <b>{card.uni === 'Universal' ? '❖ ' : ''}{card.name}</b>
      <i>{[card.aff.join('/'), card.classification || card.facility || card.shipClass, card.type].filter(Boolean).join(' · ')}</i>
      {card.requires && <p><em>Requires</em> {card.requires}</p>}
      {card.attempt && <p><em>Attempted by</em> <Words text={card.attempt} /></p>}
      {card.skills && <p><Words text={card.skills.replace(/\n/g, '  ')} /></p>}
      {card.text && <p><Words text={card.text} /></p>}
      {card.staffing && <p><em>Staffing</em> <Words text={card.staffing} /></p>}
      {card.equipment && <p>{card.equipment}</p>}
      <p className="stats">{stats.filter(([, v]) => v).map(([k, v]) => <span key={k}>{k} <b>{v}</b></span>)}</p>
    </div>
  );
}
