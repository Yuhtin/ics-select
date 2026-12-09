/** Without an interaction for this long, the member is no longer counted as active. */
export const ACTIVITY_IDLE_MS = 2 * 60_000;
/** Active seconds that add up before a pulse is sent. */
export const ACTIVITY_PULSE_SECONDS = 30;
/** The most seconds one pulse carries, and the most kept waiting to be sent. */
export const ACTIVITY_PULSE_MAX_SECONDS = 60;
/** How often the clock adds up the time and checks whether a pulse is due. */
export const ACTIVITY_TICK_MS = 5_000;
/** A stretch longer than this between two additions means the page was not running; it is not counted. */
export const ACTIVITY_GAP_MS = 30_000;

export interface ActivityClockOptions {
  /**
   * Sends a pulse of whole active seconds. Resolves when the pulse was
   * delivered and rejects when it was not. `final` is true for the pulse sent
   * as the page or the problem is left.
   */
  send: (seconds: number, final: boolean) => Promise<unknown>;
  /** Called with the seconds of each delivered pulse. */
  onDelivered?: (seconds: number) => void;
  /** Whether the document is visible when the clock starts. */
  visible: boolean;
  now?: () => number;
}

export interface ActivityClock {
  /** The member pressed a key, clicked or scrolled. */
  interact(): void;
  /** The document became visible or hidden. */
  setVisible(visible: boolean): void;
  /** Sends the whole seconds counted so far; for when the page is being left. */
  flush(): void;
  /** Sends the whole seconds counted so far and ends the clock. */
  stop(): void;
}

/**
 * Counts the time a member is active on a problem and reports it in pulses.
 *
 * Time counts while the document is visible and the last interaction was at
 * most two minutes ago; it starts with the first interaction. A stretch during
 * which the page was not running (the computer was asleep) is left out. Every 30 seconds
 * counted, a pulse carries them to `send`. The seconds of a pulse that was not
 * delivered go back to be sent with the next one, which leaves at least 30
 * seconds after the attempt; at most 60 seconds wait at a time. Seconds
 * are handed to `send` once: a delivered pulse is never sent again. Nothing
 * here throws, and a failing `send` is not reported anywhere.
 */
export function createActivityClock({ send, onDelivered, visible, now = Date.now }: ActivityClockOptions): ActivityClock {
  const pulseMs = ACTIVITY_PULSE_SECONDS * 1000;
  const maxWaitingMs = ACTIVITY_PULSE_MAX_SECONDS * 1000;
  let isVisible = visible;
  let lastInteractionAt: number | null = null;
  // The instant up to which the time has been added up.
  let countedUntil = now();
  // Active time not yet handed to `send`.
  let waitingMs = 0;
  let sending = 0;
  let lastAttemptAt: number | null = null;
  let stopped = false;

  /** Adds the active time since the last call to the waiting time. */
  const count = (at: number) => {
    if (isVisible && lastInteractionAt !== null && at - countedUntil <= ACTIVITY_GAP_MS) {
      const activeUntil = Math.min(at, lastInteractionAt + ACTIVITY_IDLE_MS);
      if (activeUntil > countedUntil) waitingMs = Math.min(waitingMs + activeUntil - countedUntil, maxWaitingMs);
    }
    countedUntil = Math.max(countedUntil, at);
  };

  const dispatch = (at: number, final: boolean) => {
    const seconds = Math.min(Math.floor(waitingMs / 1000), ACTIVITY_PULSE_MAX_SECONDS);
    if (seconds < 1) return;
    // From here the seconds belong to this pulse; they come back only if it is not delivered.
    waitingMs -= seconds * 1000;
    sending += 1;
    lastAttemptAt = at;
    let pulse: Promise<unknown>;
    try {
      pulse = Promise.resolve(send(seconds, final));
    } catch (err) {
      pulse = Promise.reject(err);
    }
    pulse
      .then(
        () => onDelivered?.(seconds),
        () => {
          waitingMs = Math.min(waitingMs + seconds * 1000, maxWaitingMs);
        },
      )
      .catch(() => undefined)
      .finally(() => {
        sending -= 1;
      });
  };

  const tick = () => {
    const at = now();
    count(at);
    const due = waitingMs >= pulseMs && (lastAttemptAt === null || at - lastAttemptAt >= pulseMs);
    if (due && sending === 0) dispatch(at, false);
  };
  const timer = setInterval(tick, ACTIVITY_TICK_MS);

  const flush = () => {
    if (stopped) return;
    const at = now();
    count(at);
    dispatch(at, true);
  };

  return {
    interact() {
      if (stopped) return;
      const at = now();
      count(at);
      lastInteractionAt = at;
    },
    setVisible(next) {
      if (stopped) return;
      count(now());
      isVisible = next;
    },
    flush,
    stop() {
      if (stopped) return;
      flush();
      stopped = true;
      clearInterval(timer);
    },
  };
}

/**
 * The active time as whole minutes, for the problem page: "18 min", "1 h 5
 * min". Null below one minute, where the page shows nothing.
 */
export function activeTimeLabel(seconds: number): string | null {
  const minutes = Number.isFinite(seconds) ? Math.floor(seconds / 60) : 0;
  if (minutes < 1) return null;
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${rest} min`;
}
