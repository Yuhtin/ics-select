'use client';

import { useEffect, useRef, useState } from 'react';
import { sendProblemActivity } from '../queries/problems';
import { createActivityClock } from './activity-clock';

interface ProblemActivityOptions {
  slug: string;
  /** Whether the page has an editor for a known member. Otherwise nothing is counted or sent. */
  enabled: boolean;
  /** The member's active seconds on the problem as the API last returned them. */
  storedSeconds: number;
}

// Listened to on the window as they pass down, so the editor, the buttons and
// any scrolling area of the page all count.
const INTERACTIONS = ['keydown', 'pointerdown', 'scroll'] as const;
const LISTENING = { capture: true, passive: true } as const;

/**
 * Counts the member's active time on the problem while `enabled` and sends it
 * to the API in pulses; a last pulse goes out when the page is left, the
 * problem changes or `enabled` turns false. Returns the member's active
 * seconds on the problem: the stored ones plus those delivered on this visit.
 * A pulse that fails changes nothing on the page.
 */
export function useProblemActivity({ slug, enabled, storedSeconds }: ProblemActivityOptions): number {
  const [delivered, setDelivered] = useState(0);
  // The stored seconds this visit started from.
  const initial = useRef(storedSeconds);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const clock = createActivityClock({
      visible: document.visibilityState === 'visible',
      send: (seconds, final) => sendProblemActivity(slug, seconds, final),
      onDelivered: (seconds) => {
        if (mounted.current) setDelivered((sum) => sum + seconds);
      },
    });
    const onVisibility = () => clock.setVisible(document.visibilityState === 'visible');
    for (const type of INTERACTIONS) window.addEventListener(type, clock.interact, LISTENING);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', clock.flush);
    return () => {
      for (const type of INTERACTIONS) window.removeEventListener(type, clock.interact, LISTENING);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', clock.flush);
      clock.stop();
    };
  }, [slug, enabled]);

  // A reload of the problem brings stored seconds that already include the delivered ones.
  return Math.max(storedSeconds, initial.current + delivered);
}
