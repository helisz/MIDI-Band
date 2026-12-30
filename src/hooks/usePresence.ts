import { useEffect, useState } from 'react';

/**
 * Keeps an overlay/menu mounted briefly while its CSS exit transition runs,
 * returning `{ mounted, phase: 'enter' | 'exit' }`.
 */
export function usePresence(open: boolean, exitDurationMs = 240): {
  mounted: boolean;
  phase: 'enter' | 'exit';
} {
  const [mounted, setMounted] = useState(open);
  const [phase, setPhase] = useState<'enter' | 'exit'>(open ? 'enter' : 'exit');

  useEffect(() => {
    if (open) {
      setMounted(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => setPhase('enter'));
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }

    setPhase('exit');
    const timer = window.setTimeout(() => {
      setMounted(false);
    }, exitDurationMs);
    return () => window.clearTimeout(timer);
  }, [open, exitDurationMs]);

  return { mounted, phase };
}
