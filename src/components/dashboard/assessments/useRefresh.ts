'use client';

import { useEffect, useState } from 'react';

const EVERY_MS = 10_000;

/**
 * A count that goes up every few seconds while the tab is showing, and as soon
 * as it shows again: put it in an effect's deps to reload what the patient's
 * app writes. Stays put while `active` is false.
 */
export function useRefresh(active = true): number {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!active) return;
    const bump = () => document.visibilityState === 'visible' && setTick((t) => t + 1);
    const timer = setInterval(bump, EVERY_MS);
    document.addEventListener('visibilitychange', bump);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', bump);
    };
  }, [active]);

  return tick;
}
