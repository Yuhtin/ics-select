import { describe, expect, it } from 'vitest';
import {
  ATTENTION_READINGS,
  READING_ALREADY_KNEW_FIRST_TRY_PCT,
  READING_LITTLE_STUDY_MINUTES,
  READING_MIN_ATTEMPTED,
  READING_STUDIED_MINUTES,
  TOPIC_READINGS,
  readTopic,
  type TopicReadingInput,
} from './problem-reading.js';

const topic = (over: Partial<TopicReadingInput>): TopicReadingInput => ({
  selfStudyMinutes: 0,
  attempted: 0,
  solved: 0,
  firstTryPct: null,
  sawSolutionFirst: 0,
  ...over,
});

describe('readTopic', () => {
  it('reads the six situations of the reference table', () => {
    // Hash Map: 4h10 of study, 7 of 8 solved, the solution opened first on one.
    expect(readTopic({ selfStudyMinutes: 250, attempted: 8, solved: 7, firstTryPct: 57, sawSolutionFirst: 1 })).toBe('STUDY_CONFIRMED');
    // Array: 3h20, 9 of 9.
    expect(readTopic({ selfStudyMinutes: 200, attempted: 9, solved: 9, firstTryPct: 78, sawSolutionFirst: 0 })).toBe('STUDY_CONFIRMED');
    // Searching: 0h40, 5 of 5, most at the first submission.
    expect(readTopic({ selfStudyMinutes: 40, attempted: 5, solved: 5, firstTryPct: 80, sawSolutionFirst: 0 })).toBe('ALREADY_KNEW_IT');
    // Dynamic Programming: 5h, 1 of 4.
    expect(readTopic({ selfStudyMinutes: 300, attempted: 4, solved: 1, firstTryPct: 0, sawSolutionFirst: 2 })).toBe('HOURS_WITHOUT_RESULT');
    // Sorting: 1h30, 1 of 3.
    expect(readTopic({ selfStudyMinutes: 90, attempted: 3, solved: 1, firstTryPct: 0, sawSolutionFirst: 2 })).toBe('LITTLE_STUDY_STUCK');
    // Heap: 2h, nothing attempted.
    expect(readTopic(topic({ selfStudyMinutes: 120 }))).toBe('DID_NOT_PRACTICE');
  });

  it('gives no reading to a topic with neither study nor problems', () => {
    expect(readTopic(topic({}))).toBeNull();
  });

  it('asks for the minimum of attempted problems before reading a result, whatever the study', () => {
    const one = READING_MIN_ATTEMPTED - 1;
    for (const selfStudyMinutes of [0, 30, 180, 600]) {
      expect(readTopic(topic({ selfStudyMinutes, attempted: one, solved: one, firstTryPct: 100 }))).toBeNull();
      expect(readTopic(topic({ selfStudyMinutes, attempted: one }))).toBeNull();
    }
    // From the minimum up, the same members are read.
    const min = READING_MIN_ATTEMPTED;
    expect(readTopic(topic({ attempted: min, solved: min, firstTryPct: 100 }))).toBe('ALREADY_KNEW_IT');
    expect(readTopic(topic({ attempted: min }))).toBe('LITTLE_STUDY_STUCK');
    expect(readTopic(topic({ selfStudyMinutes: 180, attempted: min, solved: min, firstTryPct: 100 }))).toBe('STUDY_CONFIRMED');
    expect(readTopic(topic({ selfStudyMinutes: 180, attempted: min }))).toBe('HOURS_WITHOUT_RESULT');
  });

  it('reads "did not practice" without a minimum of problems', () => {
    expect(readTopic(topic({ selfStudyMinutes: 1 }))).toBe('DID_NOT_PRACTICE');
  });

  it('uses the same minutes for "studied" and for "little study" in a good and in a poor result', () => {
    const poor = { attempted: 4, solved: 1, firstTryPct: 0, sawSolutionFirst: 0 };
    const good = { attempted: 5, solved: 5, firstTryPct: 80, sawSolutionFirst: 0 };
    const at = (result: typeof poor, selfStudyMinutes: number) => readTopic({ ...result, selfStudyMinutes });

    expect(at(good, READING_LITTLE_STUDY_MINUTES - 1)).toBe('ALREADY_KNEW_IT');
    expect(at(poor, READING_LITTLE_STUDY_MINUTES - 1)).toBe('LITTLE_STUDY_STUCK');
    // Between the two values, the same minutes give no reading to either result.
    for (const minutes of [READING_LITTLE_STUDY_MINUTES, READING_STUDIED_MINUTES - 1]) {
      expect(at(good, minutes)).toBeNull();
      expect(at(poor, minutes)).toBeNull();
    }
    expect(at(good, READING_STUDIED_MINUTES)).toBe('STUDY_CONFIRMED');
    expect(at(poor, READING_STUDIED_MINUTES)).toBe('HOURS_WITHOUT_RESULT');
    expect(READING_LITTLE_STUDY_MINUTES).toBeLessThan(READING_STUDIED_MINUTES);
  });

  // Eleven members, one topic each.
  it.each([
    ['studied a lot, solves most on their own', { selfStudyMinutes: 240, attempted: 6, solved: 5, firstTryPct: 60, sawSolutionFirst: 1 }, 'STUDY_CONFIRMED'],
    ['studied a lot, solves few', { selfStudyMinutes: 300, attempted: 5, solved: 1, firstTryPct: 0, sawSolutionFirst: 1 }, 'HOURS_WITHOUT_RESULT'],
    ['studied a lot, solves all after opening the solution', { selfStudyMinutes: 200, attempted: 4, solved: 4, firstTryPct: 25, sawSolutionFirst: 3 }, 'HOURS_WITHOUT_RESULT'],
    ['no study, everything at the first submission', { selfStudyMinutes: 0, attempted: 3, solved: 3, firstTryPct: 100, sawSolutionFirst: 0 }, 'ALREADY_KNEW_IT'],
    ['little study, solves all after several submissions', { selfStudyMinutes: 30, attempted: 4, solved: 4, firstTryPct: 25, sawSolutionFirst: 0 }, null],
    ['little study, solves few', { selfStudyMinutes: 45, attempted: 4, solved: 1, firstTryPct: 0, sawSolutionFirst: 2 }, 'LITTLE_STUDY_STUCK'],
    ['no study, tried two and solved none', { selfStudyMinutes: 0, attempted: 2, solved: 0, firstTryPct: null, sawSolutionFirst: 0 }, 'LITTLE_STUDY_STUCK'],
    ['studied a lot, one problem solved at once', { selfStudyMinutes: 400, attempted: 1, solved: 1, firstTryPct: 100, sawSolutionFirst: 0 }, null],
    ['no study, one problem failed', { selfStudyMinutes: 0, attempted: 1, solved: 0, firstTryPct: null, sawSolutionFirst: 0 }, null],
    ['study between the two values, solves most', { selfStudyMinutes: 110, attempted: 5, solved: 4, firstTryPct: 75, sawSolutionFirst: 0 }, null],
    ['studied, solves half', { selfStudyMinutes: 180, attempted: 4, solved: 2, firstTryPct: 50, sawSolutionFirst: 1 }, null],
  ] as const)('reads the member who %s', (_who, input, expected) => {
    expect(readTopic(input)).toBe(expected);
  });

  it('asks for the first-try percentage before saying the member already knew the topic', () => {
    const good = { selfStudyMinutes: 10, attempted: 5, solved: 5, sawSolutionFirst: 0 };
    expect(readTopic({ ...good, firstTryPct: READING_ALREADY_KNEW_FIRST_TRY_PCT })).toBe('ALREADY_KNEW_IT');
    expect(readTopic({ ...good, firstTryPct: READING_ALREADY_KNEW_FIRST_TRY_PCT - 1 })).toBeNull();
  });

  it('uses the solved share at its two thresholds', () => {
    const studied = { selfStudyMinutes: 240, firstTryPct: 50, sawSolutionFirst: 0 };
    expect(readTopic({ ...studied, attempted: 5, solved: 3 })).toBe('STUDY_CONFIRMED'); // 60%
    expect(readTopic({ ...studied, attempted: 2, solved: 1 })).toBeNull(); // 50%: between the two
    expect(readTopic({ ...studied, attempted: 5, solved: 2 })).toBeNull(); // 40%: not yet poor
    expect(readTopic({ ...studied, attempted: 10, solved: 3 })).toBe('HOURS_WITHOUT_RESULT'); // 30%
  });

  it('does not count as a good result problems solved after opening the solution', () => {
    const studied = { selfStudyMinutes: 240, attempted: 6, solved: 6, firstTryPct: 50 };
    expect(readTopic({ ...studied, sawSolutionFirst: 2 })).toBe('STUDY_CONFIRMED'); // a third
    expect(readTopic({ ...studied, sawSolutionFirst: 3 })).toBeNull(); // half: between the two
    expect(readTopic({ ...studied, sawSolutionFirst: 4 })).toBe('HOURS_WITHOUT_RESULT');
    expect(readTopic({ ...studied, selfStudyMinutes: 30, sawSolutionFirst: 4 })).toBe('LITTLE_STUDY_STUCK');
  });

  it('marks the two readings that need attention', () => {
    expect([...ATTENTION_READINGS].sort()).toEqual(['HOURS_WITHOUT_RESULT', 'LITTLE_STUDY_STUCK']);
    for (const reading of ATTENTION_READINGS) expect(TOPIC_READINGS).toContain(reading);
  });
});
