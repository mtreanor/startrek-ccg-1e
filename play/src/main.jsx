import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Decks, DeckBuilder } from './Decks.jsx';
import GamePage from './GamePage.jsx';
import Home from './Home.jsx';
import { api, loadCatalog } from './api.jsx';
import './themes.js';
import './themes.css';
import './play.css';
import './table.css';

function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [hello, setHello] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const moved = () => setPath(window.location.pathname);
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, []);
  useEffect(() => {
    api('GET', 'hello').then(setHello, (e) => setError(e.message));
    loadCatalog().then(setCatalog, (e) => setError(e.message));
  }, []);

  if (error) return <div className="page"><p className="notice bad">{error}</p></div>;
  if (!hello || !catalog) return <div className="page loading">Hailing frequencies open…</div>;
  const [, first, second, third] = path.split('/');
  if (first === 'game' && second) return <GamePage key={path} code={second.toUpperCase()} linkKey={third} catalog={catalog} />;
  if (first === 'decks' && second) return <DeckBuilder key={second} id={second} catalog={catalog} />;
  if (first === 'decks') return <Decks catalog={catalog} />;
  return <Home hello={hello} onHello={setHello} />;
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
