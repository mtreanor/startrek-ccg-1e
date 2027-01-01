import { useEffect, useState } from 'react';
import Table from './Table.jsx';
import { DeckSelect } from './Home.jsx';
import { api, gamePath, go, memory } from './api.jsx';
import { Header } from './bits.jsx';

// A game opens from a player's own link, /game/CODE/KEY. The key says which player it is.
export default function GamePage({ code, linkKey, catalog }) {
  const [seat, setSeat] = useState(() => { const s = memory.seat(code); return s && (!linkKey || s.key === linkKey) ? s : null; });
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { document.title = `Game ${code} · Star Trek CCG`; return () => { document.title = 'Star Trek CCG'; }; }, [code]);
  // Keep the whole link in the address bar, so a bookmark or a copied address works.
  useEffect(() => { if (seat && !linkKey) window.history.replaceState(null, '', gamePath(code, seat.key)); }, [code, linkKey, seat]);

  const enter = (g) => { const s = { code, key: linkKey, seat: g.seat }; memory.sit(s); setSeat(s); };
  const opened = (g) => { if (g.phase === 'lobby' && !g.seats[g.seat].taken) setGame(g); else enter(g); };
  useEffect(() => {
    if (seat) return;
    if (!linkKey) setError('That address is missing the part that says who you are. Use the link you were sent for this game.');
    else api('GET', `games/${code}/${linkKey}`).then(opened, (e) => setError(e.message));
  }, [code, linkKey]);

  if (error) return <div className="page"><Header /><p className="notice bad">{error}</p><div><button onClick={() => go('/')}>Go to games</button></div></div>;
  if (seat) return <Table code={code} seat={seat} catalog={catalog} onRefused={(why) => { memory.leave(code); setSeat(null); setError(why === 'gone' ? 'This game was deleted.' : 'This link doesn’t go to a game any more. It was probably deleted.'); }} />;
  if (!game) return <div className="page loading">Opening your game…</div>;
  return <Join code={code} linkKey={linkKey} game={game} onSeat={enter} />;
}

// The second player's first visit.
function Join({ code, linkKey, game, onSeat }) {
  const [decks, setDecks] = useState(null);
  const [name, setName] = useState(memory.name);
  const [deck, setDeck] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { api('GET', 'decks').then(setDecks, (e) => setError(e.message)); }, []);
  const host = game.seats[0].name;
  async function sit(e) {
    e.preventDefault();
    memory.name = name.trim();
    try { onSeat(await api('POST', `games/${code}/${linkKey}`, { name, deck })); } catch (err) { setError(err.message); }
  }
  return (
    <div className="page narrow">
      <Header />
      {error && <p className="notice bad">{error}</p>}
      <form className="box" onSubmit={sit}>
        <h2>Join {host}’s game</h2>
        <label>Your name<input value={name} required maxLength={24} autoFocus onChange={(e) => setName(e.target.value)} /></label>
        {game.preset ? <p>You’ll play <b>{game.preset}</b>, chosen by {host}.</p>
          : <label>Your deck<DeckSelect decks={decks} value={deck} onChange={setDeck} empty="Choose a deck" required /></label>}
        <button className="go">Take your seat</button>
        <p className="hint">This link is yours for the whole game. Keep it to come back on any device.</p>
      </form>
    </div>
  );
}
