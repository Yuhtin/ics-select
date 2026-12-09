import { describe, expect, it } from 'vitest';
import { ITEM_OUTCOMES, TOPIC_READINGS } from '@ics-select/shared';
import {
  CODE_DISPLAY_MAX_LENGTH,
  ITEM_OUTCOME_LABEL,
  NO_COMPARISON,
  READING_LABEL,
  TONE_TEXT,
  cohortDelta,
  displayCode,
  formatCount,
  formatDuration,
  formatHours,
  topicsNeedingAttention,
} from './member-problems';

describe('formatHours', () => {
  it('writes hours and two digits of minutes', () => {
    expect(formatHours(0)).toBe('0h00');
    expect(formatHours(40)).toBe('0h40');
    expect(formatHours(250)).toBe('4h10');
    expect(formatHours(1704)).toBe('28h24');
    expect(formatHours(59.6)).toBe('1h00');
  });
});

describe('formatDuration', () => {
  it('writes seconds under a minute and whole minutes from there', () => {
    expect(formatDuration(45)).toBe('45 s');
    expect(formatDuration(60)).toBe('1 min');
    expect(formatDuration(1080)).toBe('18 min');
    expect(formatDuration(1530)).toBe('26 min');
  });
});

describe('formatCount', () => {
  it('keeps whole numbers whole and shows a half', () => {
    expect(formatCount(3)).toBe('3');
    expect(formatCount(2.5)).toBe('2.5');
  });
});

describe('cohortDelta', () => {
  it('shows an em dash when there is no cohort', () => {
    expect(cohortDelta(4, null, 'higher')).toEqual(NO_COMPARISON);
    expect(NO_COMPARISON).toEqual({ kind: 'mute', text: '—' });
  });

  it('says equal without a colour', () => {
    expect(cohortDelta(3, 3, 'higher')).toEqual({ kind: 'mute', text: '= cohort 3' });
  });

  it('colours a higher value as good when higher is better', () => {
    expect(cohortDelta(4, 1, 'higher')).toEqual({ kind: 'up', text: '↑ 3 vs cohort 1' });
    expect(cohortDelta(1, 4, 'higher')).toEqual({ kind: 'down', text: '↓ 3 vs cohort 4' });
  });

  it('colours a lower value as good when lower is better, with the arrow following the value', () => {
    expect(cohortDelta(1, 3, 'lower')).toEqual({ kind: 'up', text: '↓ 2 vs cohort 3' });
    expect(cohortDelta(5, 3, 'lower')).toEqual({ kind: 'down', text: '↑ 2 vs cohort 3' });
  });

  it('leaves a neutral measure without a colour', () => {
    expect(cohortDelta(7, 0, 'neutral')).toEqual({ kind: 'mute', text: '↑ 7 vs cohort 0' });
  });

  it('formats both numbers with the given unit, and a half as a half', () => {
    expect(cohortDelta(360, 1440, 'lower', formatDuration)).toEqual({ kind: 'up', text: '↓ 18 min vs cohort 24 min' });
    expect(cohortDelta(1, 0.5, 'lower')).toEqual({ kind: 'down', text: '↑ 0.5 vs cohort 0.5' });
  });

  it('shows the cohort alone when the member has no value', () => {
    expect(cohortDelta(null, 50, 'higher', (n) => `${n}%`)).toEqual({ kind: 'mute', text: 'cohort 50%' });
  });
});

describe('labels', () => {
  it('has a label and a colour token for every reading and every outcome', () => {
    for (const reading of TOPIC_READINGS) {
      expect(READING_LABEL[reading].label).not.toBe('');
      expect(TONE_TEXT[READING_LABEL[reading].tone]).toMatch(/^text-outcome-/);
    }
    for (const outcome of ITEM_OUTCOMES) expect(TONE_TEXT[ITEM_OUTCOME_LABEL[outcome].tone]).toMatch(/^text-outcome-/);
    // A skipped item has its own colour: it is not shown as studied.
    expect(TONE_TEXT[ITEM_OUTCOME_LABEL.SKIPPED.tone]).toBe('text-outcome-skipped');
  });

  it('counts the topics whose reading asks for attention', () => {
    expect(
      topicsNeedingAttention([
        { reading: 'STUDY_CONFIRMED' }, { reading: 'HOURS_WITHOUT_RESULT' }, { reading: 'LITTLE_STUDY_STUCK' },
        { reading: 'DID_NOT_PRACTICE' }, { reading: 'ALREADY_KNEW_IT' }, { reading: null },
      ]),
    ).toBe(2);
  });
});

describe('displayCode', () => {
  it('shows short code whole and cuts long code at the limit', () => {
    expect(displayCode('def f():\n    return 1\n')).toEqual({ text: 'def f():\n    return 1\n', truncated: false });
    const long = displayCode('x'.repeat(CODE_DISPLAY_MAX_LENGTH + 5));
    expect(long.truncated).toBe(true);
    expect(long.text).toHaveLength(CODE_DISPLAY_MAX_LENGTH);
  });
});
