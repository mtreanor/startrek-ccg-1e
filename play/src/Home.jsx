import { useEffect, useState } from 'react';
import { PHASE_NAMES } from '../shared/engine.js';
import { Link, api, gamePath, go, memory } from './api.jsx';
import { Header, ago } from './bits.jsx';

export default function Home({ hello, onHello }) {
  const [decks, setDecks] = useState(null);
  const [games, setGames] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('GET', 'decks').then(setDecks, (e) => setError(e.message));
  }, []);
  useEffect(() => { api('GET', 'games').then(setGames, (e) => setError(e.message)); }, [hello]);
  return (
    <div className="page">
      <Header here="home" />
      {error && <p className="notice bad">{error}</p>}
      {hello.saving === 'files' && <p className="notice">No database is connected, so games are saved only on this computer. Set MONGODB_URI to keep them.</p>}
      <div className="home">
        {hello.allowed ? <NewGame decks={decks} onError={setError} /> : <Unlock onHello={onHello} />}
        <LoadGame games={games} setGames={setGames} onError={setError} all={hello.allowed} />
      </div>
    </div>
  );
}

export function DeckSelect({ decks, value, onChange, empty, ...rest }) {
  const mine = (decks || []).filter((d) => !d.starter), starters = (decks || []).filter((d) => d.starter);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      <option value="">{empty}</option>
      {mine.length > 0 && <optgroup label="Your decks">{mine.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>}
      <optgroup label="Starter decks">{starters.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>
    </select>
  );
}

function NewGame({ decks, onError }) {
  const [solo, setSolo] = useState(false);
  const [name, setName] = useState(memory.name);
  const [oppName, setOppName] = useState('');
  const [deck, setDeck] = useState('');
  const [oppDeck, setOppDeck] = useState('');
  const [fast, setFast] = useState(false);
  const [busy, setBusy] = useState(false);
  async function start(e) {
    e.preventDefault();
    setBusy(true);
    memory.name = name.trim();
    try {
      const seat = await api('POST', 'games', { solo, name, oppName, deck, oppDeck, fast });
      memory.sit(seat);
      go(gamePath(seat.code, seat.key));
    } catch (err) { onError(err.message); setBusy(false); }
  }
  return (
    <form className="box" onSubmit={start}>
      <h2>New game</h2>
      <div className="choice" role="radiogroup" aria-label="Who’s playing">
        <button type="button" role="radio" aria-checked={!solo} onClick={() => setSolo(false)}><b>Two players online</b><span>A link for each of you</span></button>
        <button type="button" role="radio" aria-checked={solo} onClick={() => setSolo(true)}><b>Both sides here</b><span>One screen, switch seats</span></button>
      </div>
      <div className="pair">
        <label>{solo ? 'First player' : 'Your name'}<input value={name} maxLength={24} required onChange={(e) => setName(e.target.value)} /></label>
        <label>{solo ? 'First deck' : 'Your deck'}<DeckSelect decks={decks} value={deck} onChange={setDeck} empty="Choose a deck" required /></label>
      </div>
      <div className="pair">
        {solo && <label>Second player<input value={oppName} maxLength={24} required onChange={(e) => setOppName(e.target.value)} /></label>}
        <label>{solo ? 'Second deck' : 'Opponent’s deck'}<DeckSelect decks={decks} value={oppDeck} onChange={setOppDeck} empty={solo ? 'Choose a deck' : 'They choose when they join'} required={solo} /></label>
      </div>
      <label className="check"><input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} /><span>Seed at the same time<small>Quicker than taking turns, which is the printed rule. Missions always alternate.</small></span></label>
      <button className="go" disabled={busy || !decks}>{busy ? 'Starting…' : 'Start game'}</button>
      <p className="hint">Want your own deck? <Link to="/decks">Build one</Link> or bring one in from a collection.</p>
    </form>
  );
}

function Unlock({ onHello }) {
  const [value, setValue] = useState('');
  const [wrong, setWrong] = useState('');
  async function submit(e) {
    e.preventDefault();
    memory.password = value;
    try {
      const hello = await api('GET', 'hello');
      if (hello.allowed) onHello(hello); else { memory.password = ''; setWrong('That password isn’t right.'); }
    } catch (err) { setWrong(err.message); }
  }
  return (
    <form className="box" onSubmit={submit}>
      <h2>New game</h2>
      <p>Creating a game takes the password. Playing in one only takes your link.</p>
      <label>Password<input type="password" autoComplete="current-password" required value={value} onChange={(e) => setValue(e.target.value)} /></label>
      {wrong && <p className="notice bad" role="alert">{wrong}</p>}
      <button className="go">Continue</button>
    </form>
  );
}

function LoadGame({ games, setGames, onError, all }) {
  async function remove(game) {
    if (!window.confirm(`Delete ${title(game)}? Both players’ links stop working, and it can’t be brought back.`)) return;
    try { await api('DELETE', `games/${game.code}`); memory.leave(game.code); setGames((g) => g.filter((x) => x.code !== game.code)); } catch (e) { onError(e.message); }
  }
  return (
    <section className="box">
      <h2>Load game</h2>
      {!games && <p className="hint">Loading games…</p>}
      {games?.length === 0 && <p className="hint">{all ? 'No games yet. Games save themselves after every move and show up here.' : 'Games you’ve opened with a link in this browser show up here.'}</p>}
      <ul className="games">
        {games?.map((g) => {
          const mine = memory.seat(g.code);
          return (
            <li key={g.code}>
              <div>
                <b>{title(g)}</b>
                <span>{g.phase === 'play' ? `Turn ${g.round}` : PHASE_NAMES[g.phase]} · {g.score.join('–')} · {ago(g.updatedAt)}</span>
                <span>{g.seats.map((s) => s.deck).filter(Boolean).join(' against ')}</span>
              </div>
              <div className="does">
                {mine ? <button className="go" onClick={() => go(gamePath(g.code, mine.key))}>Resume</button>
                  : g.keys?.map((key, i) => <button key={key} onClick={() => go(gamePath(g.code, key))}>{g.solo ? 'Resume' : g.seats[i].name ? `Play as ${g.seats[i].name}` : 'Join'}</button>)}
                {all && <button className="quiet" aria-label={`Delete ${title(g)}`} title="Delete" onClick={() => remove(g)}>✕</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
const title = (g) => `${g.seats[0].name || '?'} vs ${g.seats[1].name || 'waiting for a player'}`;
