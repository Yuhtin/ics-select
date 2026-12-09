import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACTIVITY_FLUSH_WAIT_MS,
  ACTIVITY_IDLE_MS,
  ACTIVITY_INTERACTIONS,
  ACTIVITY_MOVE_INTERACTION,
  ACTIVITY_MOVE_INTERVAL_MS,
  ACTIVITY_PULSE_MAX_SECONDS,
  ACTIVITY_PULSE_SECONDS,
  activeTimeLabel,
  atMostEvery,
  createActivityClock,
  settledWithin,
  type ActivityClock,
} from './activity-clock';

type Sent = { seconds: number; final: boolean };

describe('activity clock', () => {
  let sent: Sent[];
  let delivered: number[];
  // What the next pulses do: true delivers, false fails. Delivers when empty.
  let outcomes: boolean[];
  let clock: ActivityClock;

  const start = (visible = true) => {
    clock = createActivityClock({
      visible,
      send: (seconds, final) => {
        sent.push({ seconds, final });
        return (outcomes.shift() ?? true) ? Promise.resolve() : Promise.reject(new Error('offline'));
      },
      onDelivered: (seconds) => delivered.push(seconds),
    });
  };
  const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000);
  const total = (list: Sent[] = sent) => list.reduce((sum, p) => sum + p.seconds, 0);
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

  /** Advances `n` seconds with an interaction every 10 seconds. */
  const work = async (n: number) => {
    for (let elapsed = 0; elapsed < n; elapsed += 10) {
      clock.interact();
      await seconds(Math.min(10, n - elapsed));
    }
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T15:00:00Z'));
    sent = [];
    delivered = [];
    outcomes = [];
  });

  afterEach(() => {
    clock?.stop();
    vi.useRealTimers();
  });

  it('keeps the rule: idle after 5 minutes, a pulse every 30 seconds, 60 at most', () => {
    expect(ACTIVITY_IDLE_MS).toBe(300_000);
    expect(ACTIVITY_PULSE_SECONDS).toBe(30);
    expect(ACTIVITY_PULSE_MAX_SECONDS).toBe(60);
  });

  it('takes typing, clicking, scrolling, touching and moving the pointer as interactions', () => {
    expect([...ACTIVITY_INTERACTIONS]).toEqual(['keydown', 'pointerdown', 'scroll', 'wheel', 'touchstart']);
    expect(ACTIVITY_MOVE_INTERACTION).toBe('pointermove');
    expect(ACTIVITY_MOVE_INTERVAL_MS).toBe(1_000);
  });

  it('counts nothing before the first interaction', async () => {
    start();
    await seconds(600);
    clock.stop();
    expect(sent).toEqual([]);
  });

  it('sends a pulse of 30 seconds for every 30 seconds of activity', async () => {
    start();
    await work(95);
    expect(sent).toEqual([
      { seconds: 30, final: false },
      { seconds: 30, final: false },
      { seconds: 30, final: false },
    ]);
    expect(delivered).toEqual([30, 30, 30]);
  });

  it('stops counting 5 minutes after the last interaction, until the next one', async () => {
    start();
    clock.interact();
    await seconds(1800);
    // Five minutes of activity, then nothing for the rest of the half hour.
    expect(total()).toBe(300);
    expect(sent).toHaveLength(10);

    clock.interact();
    await seconds(31);
    expect(total()).toBe(330);
  });

  it('keeps counting through 4 minutes of reading with no interaction', async () => {
    start();
    clock.interact();
    await seconds(240);
    clock.interact();
    await seconds(60);
    clock.stop();
    expect(total()).toBe(300);
  });

  it('counts the time up to the idle limit when the next interaction comes later', async () => {
    start();
    clock.interact();
    await seconds(299);
    clock.interact();
    await seconds(302);
    clock.stop();
    // 299 seconds, then 5 more minutes from the second interaction; the last 2 seconds were idle.
    expect(total()).toBe(599);
  });

  it('leaves out a stretch during which the page was not running', async () => {
    start();
    clock.interact();
    await seconds(10);
    // The computer sleeps for an hour: the time jumps and no timer runs meanwhile.
    vi.setSystemTime(Date.now() + 60 * 60_000);
    await seconds(5);
    clock.interact();
    await seconds(20);
    clock.stop();
    // 10 seconds before the sleep and 20 after the interaction that followed it.
    expect(total()).toBe(30);
  });

  it('counts nothing while the document is hidden', async () => {
    start();
    clock.interact();
    await seconds(10);
    clock.setVisible(false);
    await seconds(300);
    expect(sent).toEqual([]);
    clock.setVisible(true);
    clock.interact();
    await seconds(21);
    expect(sent).toEqual([{ seconds: 30, final: false }]);
  });

  it('resumes when the document is shown again within 5 minutes of the last interaction', async () => {
    start();
    clock.interact();
    await seconds(10);
    clock.setVisible(false);
    await seconds(240);
    clock.setVisible(true);
    // 50 seconds are left of the five minutes that started with the interaction.
    await seconds(900);
    clock.stop();
    expect(total()).toBe(60);
  });

  it('counts nothing when it starts with the document hidden', async () => {
    start(false);
    clock.interact();
    await seconds(600);
    clock.stop();
    expect(sent).toEqual([]);
  });

  it('interactions while hidden do not count as time', async () => {
    start();
    clock.setVisible(false);
    await work(120);
    clock.stop();
    expect(sent).toEqual([]);
  });

  it('sends the remaining whole seconds as a final pulse when it stops', async () => {
    start();
    await work(42);
    expect(sent).toEqual([{ seconds: 30, final: false }]);
    clock.stop();
    expect(sent).toEqual([{ seconds: 30, final: false }, { seconds: 12, final: true }]);
  });

  it('sends no final pulse below one second', async () => {
    start();
    clock.interact();
    await vi.advanceTimersByTimeAsync(900);
    clock.stop();
    expect(sent).toEqual([]);
  });

  it('flush sends what was counted and the clock goes on', async () => {
    start();
    await work(12);
    void clock.flush();
    expect(sent).toEqual([{ seconds: 12, final: false }]);
    void clock.flush();
    expect(sent).toHaveLength(1);
    await work(35);
    // The next pulse carries every whole second counted since the flush.
    expect(sent[1]).toEqual({ seconds: 33, final: false });
    expect(total()).toBe(45);
  });

  it('does nothing after it stopped', async () => {
    start();
    await work(12);
    clock.stop();
    const after = sent.length;
    clock.interact();
    clock.setVisible(true);
    await seconds(300);
    await clock.flush();
    clock.stop();
    expect(sent).toHaveLength(after);
  });

  it('flush marks the pulse as final when the page is being left', async () => {
    start();
    await work(12);
    void clock.flush(true);
    expect(sent).toEqual([{ seconds: 12, final: true }]);
  });

  it('flush resolves once its pulse has been delivered', async () => {
    const pending: Array<() => void> = [];
    clock = createActivityClock({
      visible: true,
      send: (n, final) => {
        sent.push({ seconds: n, final });
        return new Promise<void>((resolve) => pending.push(resolve));
      },
      onDelivered: (n) => delivered.push(n),
    });
    await work(12);
    let flushed = false;
    void clock.flush().then(() => {
      flushed = true;
    });
    await seconds(0);
    expect(sent).toEqual([{ seconds: 12, final: false }]);
    expect(flushed).toBe(false);
    pending[0]!();
    await seconds(0);
    expect(flushed).toBe(true);
    expect(delivered).toEqual([12]);
  });

  it('flush waits for a pulse already on its way as well as its own', async () => {
    const pending: Array<() => void> = [];
    clock = createActivityClock({
      visible: true,
      send: (n, final) => {
        sent.push({ seconds: n, final });
        return new Promise<void>((resolve) => pending.push(resolve));
      },
      onDelivered: (n) => delivered.push(n),
    });
    await work(42);
    expect(sent).toEqual([{ seconds: 30, final: false }]);
    let flushed = false;
    void clock.flush().then(() => {
      flushed = true;
    });
    expect(sent[1]).toEqual({ seconds: 12, final: false });
    pending[1]!();
    await seconds(0);
    expect(flushed).toBe(false);
    pending[0]!();
    await seconds(0);
    expect(flushed).toBe(true);
    expect(sum(delivered)).toBe(42);
  });

  it('flush resolves when its pulse fails, and the seconds stay for the next one', async () => {
    start();
    outcomes = [false];
    await work(12);
    await expect(clock.flush()).resolves.toBeUndefined();
    expect(delivered).toEqual([]);
    clock.stop();
    expect(sent).toEqual([{ seconds: 12, final: false }, { seconds: 12, final: true }]);
  });

  it('flush resolves at once with nothing to send, and after the clock stopped', async () => {
    start();
    await expect(clock.flush()).resolves.toBeUndefined();
    clock.stop();
    await expect(clock.flush()).resolves.toBeUndefined();
    expect(sent).toEqual([]);
  });

  it('carries the seconds of a failed pulse into the next one', async () => {
    start();
    outcomes = [false];
    await work(31);
    expect(sent).toEqual([{ seconds: 30, final: false }]);
    expect(delivered).toEqual([]);
    await work(30);
    // The next pulse, 30 seconds after the attempt, carries both halves.
    expect(sent[1]).toEqual({ seconds: 60, final: false });
    expect(delivered).toEqual([60]);
  });

  it('waits 30 seconds after a failed pulse before the next attempt', async () => {
    start();
    outcomes = [false, false, false];
    await work(31);
    expect(sent).toHaveLength(1);
    await work(25);
    expect(sent).toHaveLength(1);
    await work(5);
    expect(sent).toHaveLength(2);
  });

  it('keeps at most 60 seconds waiting while pulses fail', async () => {
    start();
    outcomes = Array.from({ length: 10 }, () => false);
    await work(300);
    expect(sent).toHaveLength(10);
    expect(Math.max(...sent.map((p) => p.seconds))).toBe(60);
    expect(delivered).toEqual([]);
    // The connection is back: one pulse of 60 seconds, then 30 at a time again.
    await work(30);
    expect(sent[10]).toEqual({ seconds: 60, final: false });
    await work(30);
    expect(sent[11]).toEqual({ seconds: 30, final: false });
    expect(delivered).toEqual([60, 30]);
  });

  it('never delivers more seconds than were counted, whatever fails', async () => {
    start();
    outcomes = [true, false, true, false, false, true, true, false, true];
    await work(270);
    clock.stop();
    await seconds(0);
    expect(sum(delivered)).toBeLessThanOrEqual(270);
    // Every pulse that was delivered was sent exactly once.
    const deliveredPulses = sent.filter((_, i) => [true, false, true, false, false, true, true, false, true][i] ?? true);
    expect(sum(delivered)).toBe(total(deliveredPulses));
  });

  it('does not send the seconds of a pulse still in flight a second time', async () => {
    const pending: Array<() => void> = [];
    clock = createActivityClock({
      visible: true,
      send: (n, final) => {
        sent.push({ seconds: n, final });
        return new Promise<void>((resolve) => pending.push(resolve));
      },
      onDelivered: (n) => delivered.push(n),
    });
    await work(75);
    // The first pulse has not been answered: no other regular pulse is sent meanwhile.
    expect(sent).toEqual([{ seconds: 30, final: false }]);
    clock.stop();
    expect(sent[1]).toEqual({ seconds: 45, final: true });
    pending.forEach((resolve) => resolve());
    await seconds(0);
    expect(sum(delivered)).toBe(75);
  });

  it('a send that throws is treated as a failed pulse', async () => {
    let fail = true;
    clock = createActivityClock({
      visible: true,
      send: (n, final) => {
        sent.push({ seconds: n, final });
        if (fail) throw new Error('no network stack');
        return Promise.resolve();
      },
      onDelivered: (n) => delivered.push(n),
    });
    await work(31);
    fail = false;
    await work(30);
    expect(delivered).toEqual([60]);
  });

  it('a failing onDelivered does not disturb the clock', async () => {
    clock = createActivityClock({
      visible: true,
      send: (n, final) => {
        sent.push({ seconds: n, final });
        return Promise.resolve();
      },
      onDelivered: () => {
        throw new Error('listener failed');
      },
    });
    await work(65);
    expect(sent).toEqual([{ seconds: 30, final: false }, { seconds: 30, final: false }]);
  });
});

describe('atMostEvery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('lets the first call through and drops the ones that come sooner than the interval', () => {
    const fn = vi.fn();
    const limited = atMostEvery(fn, 1_000);
    limited();
    for (let i = 0; i < 50; i += 1) {
      vi.advanceTimersByTime(10);
      limited();
    }
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(500);
    limited();
    expect(fn).toHaveBeenCalledTimes(2);
    limited();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('a pointer that keeps moving keeps the member active through the clock', async () => {
    const sent: number[] = [];
    const clock = createActivityClock({ visible: true, send: async (n) => void sent.push(n) });
    const move = atMostEvery(clock.interact, ACTIVITY_MOVE_INTERVAL_MS);
    // Ten minutes of the pointer moving every 50 ms and nothing else.
    for (let i = 0; i < 12_000; i += 1) {
      move();
      await vi.advanceTimersByTimeAsync(50);
    }
    clock.stop();
    expect(sent.reduce((a, b) => a + b, 0)).toBe(600);
  });
});

describe('settledWithin', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const settled = (work: Promise<unknown>, ms: number) => {
    const state = { done: false };
    void settledWithin(work, ms).then(() => {
      state.done = true;
    });
    return state;
  };

  it('waits no longer than 1.5 seconds for a Submit', () => {
    expect(ACTIVITY_FLUSH_WAIT_MS).toBe(1_500);
  });

  it('resolves as soon as the work ends', async () => {
    let finish!: () => void;
    const state = settled(new Promise<void>((resolve) => (finish = resolve)), 1_500);
    await vi.advanceTimersByTimeAsync(200);
    expect(state.done).toBe(false);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resolves after the limit when the work has not ended', async () => {
    const state = settled(new Promise<void>(() => {}), 1_500);
    await vi.advanceTimersByTimeAsync(1_499);
    expect(state.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(state.done).toBe(true);
  });

  it('resolves when the work rejects', async () => {
    await expect(settledWithin(Promise.reject(new Error('offline')), 1_500)).resolves.toBeUndefined();
  });
});

describe('activeTimeLabel', () => {
  it.each([
    [0, null],
    [59, null],
    [60, '1 min'],
    [119, '1 min'],
    [18 * 60 + 59, '18 min'],
    [59 * 60 + 59, '59 min'],
    [3600, '1 h'],
    [3900, '1 h 5 min'],
    [86_400, '24 h'],
    [NaN, null],
    [-30, null],
  ])('%d seconds is shown as %j', (seconds, label) => {
    expect(activeTimeLabel(seconds)).toBe(label);
  });
});
