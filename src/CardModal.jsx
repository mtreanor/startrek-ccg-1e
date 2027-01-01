import { useEffect, useRef, useState } from 'react';
import { imageUrl, loadText, nameKey, rarityClass, wikiUrl } from './cards.js';
import { Symbol, Words } from './Symbol.jsx';
import { Stepper, Toggle } from './controls.jsx';
import { copiesIn } from './decks.js';
import { isIcon } from './icons.js';

export default function CardModal({ card, cards, canEdit, decks, pending, onCopies, onSave, onOpen, onClose, toasts }) {
  const dialogRef = useRef(null);
  const [text, setText] = useState(null); // every card's words, once loaded

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  useEffect(() => { dialogRef.current?.scrollTo(0, 0); }, [card.id]);
  useEffect(() => { loadText().then(setText).catch(() => setText({})); }, []);

  // Add a history entry while the card is open, so the phone's back
  // gesture/button closes the card instead of leaving the site.
  useEffect(() => {
    if (!window.history.state?.cardModal) window.history.pushState({ cardModal: true }, '');
    const onPop = () => { if (dialogRef.current?.open) dialogRef.current.close(); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const close = () => dialogRef.current?.close();
  const handleClose = () => {
    if (window.history.state?.cardModal) window.history.back();
    onClose();
  };

  const image = imageUrl(card);
  const imageFrom = card.image ? cards.find((c) => c.id === card.image) : null;
  const others = cards.filter((c) => c.id !== card.id && nameKey(c.name) === nameKey(card.name));
  const isPending = (field) => pending.has(`${card.id}:${field}`);

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-label={card.name}
      onClose={handleClose}
      onClick={(e) => { if (e.target === dialogRef.current) close(); }}
    >
      <div className="modal-body">
        <button className="close" aria-label="Close" onClick={close}>×</button>

        <div className="modal-image">
          {image ? <img key={image} src={image} alt={`${card.name} card`} className="card-image" width="500" height="699" />
            : <div className="image-placeholder">No picture of this card yet</div>}
          {imageFrom && <p className="hint">Picture from {imageFrom.set}</p>}
        </div>

        <div className="modal-details">
          <p className="eyebrow">{[card.set, card.year, card.number].filter(Boolean).join(' · ')}</p>
          <h2 className="modal-title"><span>{card.uni && <><Symbol name={card.uni} /> </>}{card.name}</span></h2>
          <p className="badges">
            <span className={`rarity-badge ${rarityClass(card.rarity)}`}>{card.rarity}</span>
            {card.foil && <span className="tag">Foil</span>}
            {card.alt && <span className="tag">{card.alt}</span>}
          </p>

          <section className="panel">
            <h3>My collection</h3>
            {!canEdit && <p className="hint">Unlock editing (top right) to change these.</p>}
            <div className="own-row">
              <Toggle checked={card.copies > 0} label="Owned" disabled={!canEdit} pending={isPending('copies')} onChange={(on) => onCopies(card, on ? card.kept || 1 : 0)} />
              <span>{card.copies ? 'Owned' : 'Not owned'}</span>
              <Stepper value={card.copies} label="copies owned" disabled={!canEdit} pending={isPending('copies')} onChange={(n) => onCopies(card, n)} />
            </div>
            <Notes key={card.id} value={card.notes} disabled={!canEdit} onSave={(v) => onSave(card, 'notes', v)} />
          </section>

          <section className="panel">
            <h3>Decks</h3>
            <ul className="deck-rows">
              {decks.list.map((d) => (
                <li key={d.name}>
                  <span>{d.name}</span>
                  <Stepper value={copiesIn(card, d.name)} label={`copies in ${d.name}`} disabled={!canEdit} pending={isPending('decks')} onChange={(n) => decks.setCopies(card, d.name, n)} />
                </li>
              ))}
            </ul>
          </section>

          <CardText card={card} text={text?.[card.id]} loading={!text} />

          {others.length > 0 && (
            <section className="panel">
              <h3>Same name in other sets</h3>
              <ul className="printings">
                {others.map((c) => (
                  <li key={c.id}>
                    <button type="button" className="card-name" onClick={() => onOpen(c.id)}>{c.set}{c.foil ? ' (foil)' : ''}{c.alt ? ` (${c.alt.toLowerCase()})` : ''}</button>
                    <span className="hint">{c.rarity}{c.copies ? ` · own ${c.copies}` : ''}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      <div className="modal-footer">
        <button className="close-bar" onClick={close}>Close</button>
      </div>
      {toasts}
    </dialog>
  );
}

// Saves when you leave the box.
function Notes({ value, disabled, onSave }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const latest = useRef();
  latest.current = () => { if (!disabled && draft.trim() !== value) onSave(draft.trim()); };
  useEffect(() => () => latest.current(), []); // closed or moved on while typing
  return (
    <label className="notes">
      <span>Notes</span>
      <textarea rows="2" maxLength={500} value={draft} disabled={disabled} onChange={(e) => setDraft(e.target.value)} onBlur={() => latest.current()} />
    </label>
  );
}

const FACTS = [
  ['classification', 'Class'], ['shipClass', 'Ship class'], ['facility', 'Facility'], ['species', 'Species'], ['staffing', 'Staffing'], ['equipment', 'Equipment'], ['restriction', 'Restriction'],
  ['quadrant', 'Quadrant'], ['requires', 'Requires'], ['attempt', 'Attempted by'], ['span', 'Span'], ['points', 'Points'],
  ['attack', 'Attack'], ['defense', 'Defense'], ['damage', 'Damage'], ['hull', 'Hull damage'],
  ['property', 'From'],
];
const STATS = [['integrity', 'Integrity'], ['cunning', 'Cunning'], ['strength', 'Strength'], ['range', 'Range'], ['weapons', 'Weapons'], ['shields', 'Shields']];

function CardText({ card, text, loading }) {
  const t = text || {};
  const stats = STATS.filter(([k]) => t[k]);
  const symbols = [...new Set([...(t.icons || '').matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]))].filter(isIcon);
  const wiki = wikiUrl(card);
  return (
    <section className="panel">
      <h3>Card</h3>
      <p className="type-line">{card.type}{card.aff.map((a, i) => <span key={a}>{i ? ' / ' : ' · '}<span className="nowrap"><Symbol name={a} /> {a}</span></span>)}</p>
      {loading && <p className="hint">Loading the card’s text…</p>}
      {t.lore && <p className="flavor"><Words text={t.lore} /></p>}
      {t.skills && <p className="words"><Words text={t.skills.replace(/\n(?=•)/g, '  ')} /></p>}
      {t.text && <p className="words"><Words text={t.text} /></p>}
      {stats.length > 0 && <dl className="card-stats">{stats.map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{t[k]}</dd></div>)}</dl>}
      <dl className="facts">
        {symbols.length > 0 && <><dt>Symbols</dt><dd className="symbol-names">{symbols.map((n) => <span key={n} className="nowrap"><Symbol name={n} /> {n}</span>)}</dd></>}
        {FACTS.filter(([k]) => t[k]).map(([k, label]) => [<dt key={k}>{label}</dt>, <dd key={`${k}-v`}><Words text={t[k]} /></dd>])}
      </dl>
      {wiki && <div className="external-links"><a className="external" href={wiki} target="_blank" rel="noreferrer">View on CardGuide wiki ↗</a></div>}
    </section>
  );
}
