import { describe, expect, it } from 'vitest';
import {
  ATTENTION_READINGS,
  READING_ALREADY_KNEW_FIRST_TRY_PCT,
  READING_LITTLE_STUDY_MINUTES,
  READING_MIN_ATTEMPTED_WITHOUT_STUDY,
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

  it('gives no reading without study while fewer than the minimum of problems is attempted', () => {
    const one = READING_MIN_ATTEMPTED_WITHOUT_STUDY - 1;
    expect(readTopic(topic({ attempted: one, solved: one, firstTryPct: 100 }))).toBeNull();
    expect(readTopic(topic({ attempted: one }))).toBeNull();
    // From the minimum up, the same member is read.
    const min = READING_MIN_ATTEMPTED_WITHOUT_STUDY;
    expect(readTopic(topic({ attempted: min, solved: min, firstTryPct: 100 }))).toBe('ALREADY_KNEW_IT');
    expect(readTopic(topic({ attempted: min }))).toBe('LITTLE_STUDY_STUCK');
  });

  it('reads a single attempted problem once the topic has study', () => {
    expect(readTopic(topic({ selfStudyMinutes: 180, attempted: 1, solved: 1, firstTryPct: 100 }))).toBe('STUDY_CONFIRMED');
    expect(readTopic(topic({ selfStudyMinutes: 180, attempted: 1 }))).toBe('HOURS_WITHOUT_RESULT');
  });

  it('separates "little study" from "studied" at the documented minutes', () => {
    const poor = { attempted: 4, solved: 1, firstTryPct: 0, sawSolutionFirst: 0 };
    expect(readTopic({ ...poor, selfStudyMinutes: READING_STUDIED_MINUTES - 1 })).toBe('LITTLE_STUDY_STUCK');
    expect(readTopic({ ...poor, selfStudyMinutes: READING_STUDIED_MINUTES })).toBe('HOURS_WITHOUT_RESULT');

    const good = { attempted: 5, solved: 5, firstTryPct: 80, sawSolutionFirst: 0 };
    expect(readTopic({ ...good, selfStudyMinutes: READING_LITTLE_STUDY_MINUTES - 1 })).toBe('ALREADY_KNEW_IT');
    expect(readTopic({ ...good, selfStudyMinutes: READING_LITTLE_STUDY_MINUTES })).toBe('STUDY_CONFIRMED');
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
