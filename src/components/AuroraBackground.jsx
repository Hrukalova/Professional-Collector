import React, { createContext, useContext, useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Button } from './ui/button';

const BackgroundContext = createContext(null);

export function BackgroundProvider({ children }) {
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(() => {
    try { return localStorage.getItem('professional-collector:background-paused') === 'true'; }
    catch { return false; }
  });
  const [hidden, setHidden] = useState(document.hidden);
  const [error, setError] = useState('');
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  function toggle() {
    const next = !paused;
    setPaused(next);
    try { localStorage.setItem('professional-collector:background-paused', String(next)); setError(''); }
    catch { setError('Настройка фона действует до перезагрузки.'); }
  }
  return <BackgroundContext.Provider value={{ paused: paused || reduced, reduced, toggle, error }}>
    <div className="aurora" data-paused={paused || hidden || reduced ? 'true' : 'false'} aria-hidden="true">
      <div className="blob-track track-a"><div className="blob blob-a" /></div>
      <div className="blob-track track-b"><div className="blob blob-b" /></div>
      <div className="blob-track track-c"><div className="blob blob-c" /></div>
      <div className="blob-track track-d"><div className="blob blob-d" /></div>
    </div>
    {children}
  </BackgroundContext.Provider>;
}

export function BackgroundToggle() {
  const { paused, reduced, toggle, error } = useContext(BackgroundContext);
  return <div className="background-setting"><Button className="background-toggle" variant="ghost" aria-label="Остановить анимацию фона" aria-pressed={Boolean(paused)} disabled={Boolean(reduced)} onClick={toggle} title={reduced ? 'Уменьшение движения включено в системе' : 'Включить или остановить живой фон'}><span aria-hidden="true">{paused ? '▷' : 'Ⅱ'}</span> Фон: {paused ? 'пауза' : 'живой'}</Button>{error && <small role="status">{error}</small>}</div>;
}
