'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { addDeliveredActivity, sendProblemActivity } from '../queries/problems';
import {
  ACTIVITY_FLUSH_WAIT_MS,
  ACTIVITY_INTERACTIONS,
  ACTIVITY_MOVE_INTERACTION,
  ACTIVITY_MOVE_INTERVAL_MS,
  atMostEvery,
  createActivityClock,
  settledWithin,
  type ActivityClock,
} from './activity-clock';

interface ProblemActivityOptions {
  slug: string;
  /** Whether the page has an editor for a known member. Otherwise nothing is counted or sent. */
  enabled: boolean;
}

// Listened to on the window as they pass down, so the editor, the buttons and
// any scrolling area of the page all count.
const LISTENING = { capture: true, passive: true } as const;

/**
 * Counts the member's active time on the problem while `enabled` and sends it
 * to the API in pulses; a last pulse goes out when the page is left, the
 * problem changes or `enabled` turns false. The seconds of each delivered
 * pulse are added to the loaded problem, which is where the page reads the
 * member's time from. A pulse that fails changes nothing on the page.
 */
export function useProblemActivity({ slug, enabled }: ProblemActivityOptions) {
  const queryClient = useQueryClient();
  const running = useRef<ActivityClock | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const clock = createActivityClock({
      visible: document.visibilityState === 'visible',
      send: (seconds, final) => sendProblemActivity(slug, seconds, final),
      // Also after the page was left: the problem stays loaded for the next visit.
      onDelivered: (seconds) => addDeliveredActivity(queryClient, slug, seconds),
    });
    running.current = clock;
    const onMove = atMostEvery(clock.interact, ACTIVITY_MOVE_INTERVAL_MS);
    const onVisibility = () => clock.setVisible(document.visibilityState === 'visible');
    const onPageHide = () => void clock.flush(true);
    for (const type of ACTIVITY_INTERACTIONS) window.addEventListener(type, clock.interact, LISTENING);
    window.addEventListener(ACTIVITY_MOVE_INTERACTION, onMove, LISTENING);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      for (const type of ACTIVITY_INTERACTIONS) window.removeEventListener(type, clock.interact, LISTENING);
      window.removeEventListener(ACTIVITY_MOVE_INTERACTION, onMove, LISTENING);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      running.current = null;
      clock.stop();
    };
  }, [slug, enabled, queryClient]);

  /**
   * Sends the time counted so far and waits for the API to have it, for at
   * most a second and a half. Always resolves: with nothing counted, with the
   * pulse not delivered, or with the wait over.
   */
  const flush = useCallback(
    (): Promise<void> => (running.current ? settledWithin(running.current.flush(), ACTIVITY_FLUSH_WAIT_MS) : Promise.resolve()),
    [],
  );

  return { flush };
}
