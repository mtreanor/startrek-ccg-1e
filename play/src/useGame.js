import { useCallback, useEffect, useRef, useState } from 'react';

// The live connection to a game. It reconnects by itself, and the server sends the
// whole table each time, so nothing can get out of step.
export function useGame(code, seat, { onPoint, onRefused }) {
  const [game, setGame] = useState(null);
  const [online, setOnline] = useState(false);
  const [notice, setNotice] = useState(null);
  const ws = useRef(null), as = useRef(0), handlers = useRef({});
  handlers.current = { onPoint, onRefused };

  useEffect(() => {
    let closed = false, timer = 0, beat = 0, tries = 0, heard = Date.now();
    function connect() {
      const socket = new WebSocket(`${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`);
      ws.current = socket;
      socket.onopen = () => { heard = Date.now(); socket.send(JSON.stringify({ t: 'join', code, key: seat.key, as: as.current })); };
      socket.onmessage = ({ data }) => {
        heard = Date.now();
        const m = JSON.parse(data);
        if (m.t === 'state') { tries = 0; setOnline(true); as.current = m.view.me; setGame(m); }
        else if (m.t === 'no') setNotice({ text: m.message, may: m.may, hard: m.hard, at: Date.now() });
        else if (m.t === 'point') handlers.current.onPoint?.(m);
        else if (m.t === 'refused' || m.t === 'gone') { closed = true; handlers.current.onRefused?.(m.t); }
      };
      socket.onclose = () => {
        if (ws.current === socket) ws.current = null;
        setOnline(false);
        if (!closed) timer = setTimeout(connect, Math.min(8000, 400 * 2 ** tries++));
      };
    }
    connect();
    // A dropped connection can look open; ask, and start again if nothing answers.
    beat = setInterval(() => {
      const s = ws.current;
      if (s?.readyState !== 1) return;
      if (Date.now() - heard > 45000) s.close(); else s.send('{"t":"ping"}');
    }, 15000);
    return () => { closed = true; clearTimeout(timer); clearInterval(beat); ws.current?.close(); };
  }, [code, seat.key]);

  const send = useCallback((m) => {
    if (ws.current?.readyState === 1) { ws.current.send(JSON.stringify(m)); return true; }
    setNotice({ text: 'Not connected. Reconnecting…', at: Date.now() });
    return false;
  }, []);
  const act = useCallback((action) => send({ t: 'act', action }), [send]);
  return { game, online, notice, clearNotice: useCallback(() => setNotice(null), []), send, act };
}
