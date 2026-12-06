import { useEffect, useState } from 'react';
export function useReducedMotion() {
  const [reduced, set] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => set(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return reduced;
}
export function useCount(value, duration = 600) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const [played, setPlayed] = useState(false);
  useEffect(() => {
    if (played || reduced) {
      setDisplay(value);
      return;
    }
    setPlayed(true);
    const start = performance.now();
    let frame;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      setDisplay(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);
  return display;
}
