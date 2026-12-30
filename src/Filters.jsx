import { useEffect, useRef } from 'react';

// Closes an open <details> dropdown when a click lands outside it.
export function useCloseOutside(ref) {
  useEffect(() => {
    const closeOutside = (e) => {
      if (ref.current?.open && !e.composedPath().includes(ref.current)) ref.current.open = false;
    };
    document.addEventListener('click', closeOutside);
    return () => document.removeEventListener('click', closeOutside);
  }, [ref]);
}

// A dropdown of set checkboxes. selected: null for every set, or the checked ones.
// options: [{ name, year, owned, total }]
export function SetFilter({ options, selected, onChange }) {
  const ref = useRef(null);
  useCloseOutside(ref);
  const checked = (name) => !selected || selected.includes(name);
  const toggle = (name) => {
    const next = options.map((o) => o.name).filter((n) => (n === name ? !checked(n) : checked(n)));
    onChange(next.length === options.length ? null : next);
  };
  const summary = !selected ? 'All sets'
    : selected.length === 0 ? 'No sets'
    : selected.length === 1 ? selected[0]
    : `${selected.length} sets`;
  return (
    <details className="color-filter series-filter" ref={ref}>
      <summary aria-label={`Sets: ${summary}`} title={selected?.length > 1 ? selected.join('\n') : undefined}>
        <span className="series-summary">{summary}</span>
      </summary>
      <div className="color-menu series-menu">
        <div className="color-all">
          <button type="button" className="ghost" onClick={() => onChange(null)}>All</button>
          <button type="button" className="ghost" onClick={() => onChange([])}>None</button>
        </div>
        {options.map((o) => (
          <div className="series-row" key={o.name}>
            <label>
              <input type="checkbox" checked={checked(o.name)} onChange={() => toggle(o.name)} />
              <span>{o.name} <span className="series-year">{o.year}</span></span>
            </label>
            <span className="series-count" title={`${o.owned} of ${o.total} owned`}>
              {o.owned === o.total ? '★ ' : ''}{o.owned}/{o.total}
            </span>
            <button type="button" className="series-only" aria-label={`Show only ${o.name}`} onClick={() => onChange([o.name])}>only</button>
          </div>
        ))}
      </div>
    </details>
  );
}

// How much of the current list is owned. The list is every filter except
// All/Owned/Missing, which would make the answer always 100% or 0%.
// Clicking the filled part of the bar shows owned cards, the rest missing ones.
export function OwnedMeter({ owned, total, everything, deck, shown, ownership, onOwnership }) {
  if (!total) return <div className="owned-meter">No cards</div>;
  const missing = total - owned;
  const percent = (owned / total) * 100;
  const where = deck ? ` in ${deck}` : '';
  const main = missing ? `${owned} of ${total} owned${where}` : `★ Complete! ${owned} of ${total}${where}`;
  const tail = ownership !== 'all' && shown < total ? `${shown} shown`
    : !missing || !everything ? ''
    : percent > 0 && percent < 1 ? '<1%' : `${Math.floor(percent)}%`;
  const part = (key, count, label) => count > 0 && (
    <button
      type="button"
      className={`${key}${ownership !== 'all' && ownership !== key ? ' dim' : ''}`}
      style={{ flexGrow: count }}
      aria-pressed={ownership === key}
      aria-label={label}
      title={ownership === key ? 'Show all' : label}
      onClick={() => onOwnership(ownership === key ? 'all' : key)}
    />
  );
  return (
    <div className={`owned-meter${missing ? '' : ' complete'}`}>
      <span aria-live="polite">{main}{tail && ` · ${tail}`}</span>
      <span className="meter-bar" role="group" aria-label="Owned and missing">
        {part('owned', owned, `Show the ${owned} owned`)}
        {part('missing', missing, `Show the ${missing} missing`)}
      </span>
    </div>
  );
}
