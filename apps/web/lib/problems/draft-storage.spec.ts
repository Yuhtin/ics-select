import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUBMISSION_CODE_MAX_LENGTH } from '@ics-select/shared';
import {
  DRAFT_KEY_PREFIX,
  DRAFT_SAVE_DELAY_MS,
  MAX_DRAFTS,
  clearDraft,
  clearMemberDrafts,
  createDraftSaver,
  draftKey,
  readDraft,
  saveDraft,
  type DraftScope,
  type DraftStorage,
  type SaveOutcome,
} from './draft-storage';

const STARTER = 'def two_sum(nums, target):\n    pass';
const CODE = 'def two_sum(nums, target):\n    return [0, 1]';
const scope = (o: Partial<DraftScope> = {}): DraftScope => ({ memberId: 'me-1', slug: 'two-sum', language: 'python', ...o });

/** In-memory Web Storage. `capacity` is the total of characters it accepts in values. */
function memoryStorage(capacity = Infinity) {
  const items = new Map<string, string>();
  const used = (except: string) => [...items].reduce((n, [k, v]) => (k === except ? n : n + v.length), 0);
  const storage: DraftStorage = {
    get length() {
      return items.size;
    },
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => {
      if (used(k) + v.length > capacity) throw new DOMException('full', 'QuotaExceededError');
      items.set(k, v);
    },
    removeItem: (k) => void items.delete(k),
  };
  return { storage, items };
}

/** A storage whose every call throws, like one blocked by the browser. */
const blocked: DraftStorage = {
  get length(): number {
    throw new Error('blocked');
  },
  key: () => {
    throw new Error('blocked');
  },
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
  removeItem: () => {
    throw new Error('blocked');
  },
};

describe('draftKey', () => {
  it('carries the versioned prefix, the member, the problem and the language', () => {
    expect(draftKey(scope())).toBe(`${DRAFT_KEY_PREFIX}me-1:two-sum:python`);
    expect(DRAFT_KEY_PREFIX).toMatch(/:v\d+:$/);
  });

  it('differs when the member, the problem or the language differs', () => {
    const keys = [scope(), scope({ memberId: 'me-2' }), scope({ slug: 'group-anagrams' }), scope({ language: 'go' })].map(draftKey);
    expect(new Set(keys).size).toBe(4);
  });

  it('a separator inside an id does not make two scopes share a key', () => {
    expect(draftKey(scope({ memberId: 'a:b', slug: 'c' }))).not.toBe(draftKey(scope({ memberId: 'a', slug: 'b:c' })));
  });
});

describe('saveDraft / readDraft', () => {
  it('restores what was saved', () => {
    const { storage } = memoryStorage();
    expect(readDraft(storage, scope(), STARTER)).toBeNull();
    expect(saveDraft(storage, scope(), CODE, STARTER)).toBe('saved');
    expect(readDraft(storage, scope(), STARTER)).toBe(CODE);
  });

  it('keeps one draft per key: a later save replaces the earlier one', () => {
    const { storage, items } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    saveDraft(storage, scope(), `${CODE}  # again`, STARTER);
    expect(items.size).toBe(1);
    expect(readDraft(storage, scope(), STARTER)).toBe(`${CODE}  # again`);
  });

  it('another member, problem or language does not see the draft', () => {
    const { storage } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    expect(readDraft(storage, scope({ memberId: 'me-2' }), STARTER)).toBeNull();
    expect(readDraft(storage, scope({ slug: 'group-anagrams' }), STARTER)).toBeNull();
    expect(readDraft(storage, scope({ language: 'go' }), STARTER)).toBeNull();
  });

  it('saving the starter code removes the stored draft', () => {
    const { storage, items } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    expect(saveDraft(storage, scope(), STARTER, STARTER)).toBe('cleared');
    expect(items.size).toBe(0);
  });

  it('a stored draft equal to the starter code is no draft, and is removed', () => {
    const { storage, items } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    // The problem's starter code changed to what the member had written.
    expect(readDraft(storage, scope(), CODE)).toBeNull();
    expect(items.size).toBe(0);
  });

  it('code longer than a submission can hold is not stored, and the earlier draft stays', () => {
    const { storage } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    expect(saveDraft(storage, scope(), 'x'.repeat(SUBMISSION_CODE_MAX_LENGTH + 1), STARTER)).toBe('too-long');
    expect(readDraft(storage, scope(), STARTER)).toBe(CODE);
    expect(saveDraft(storage, scope(), 'x'.repeat(SUBMISSION_CODE_MAX_LENGTH), STARTER)).toBe('saved');
  });

  it.each([
    ['not JSON', '{oops'],
    ['a JSON string', '"def f(): pass"'],
    ['null', 'null'],
    ['an array', '[1, 2]'],
    ['code that is not text', '{"code":42,"at":1}'],
    ['no date', '{"code":"x"}'],
    ['a date that is not a number', '{"code":"x","at":"today"}'],
    ['an empty string', ''],
  ])('an entry holding %s reads as no draft and is removed', (_label, raw) => {
    const { storage, items } = memoryStorage();
    items.set(draftKey(scope()), raw);
    expect(readDraft(storage, scope(), STARTER)).toBeNull();
    expect(items.size).toBe(0);
    expect(saveDraft(storage, scope(), CODE, STARTER)).toBe('saved');
  });

  it('a stored draft longer than the limit reads as no draft', () => {
    const { storage, items } = memoryStorage();
    items.set(draftKey(scope()), JSON.stringify({ code: 'x'.repeat(SUBMISSION_CODE_MAX_LENGTH + 1), at: 1 }));
    expect(readDraft(storage, scope(), STARTER)).toBeNull();
  });

  it('without a storage or a member nothing is stored and nothing throws', () => {
    const { storage, items } = memoryStorage();
    expect(saveDraft(null, scope(), CODE, STARTER)).toBe('failed');
    expect(saveDraft(storage, null, CODE, STARTER)).toBe('failed');
    expect(items.size).toBe(0);
    expect(readDraft(null, scope(), STARTER)).toBeNull();
    expect(readDraft(storage, null, STARTER)).toBeNull();
    expect(saveDraft(null, null, STARTER, STARTER)).toBe('cleared');
  });

  it('a storage that throws on every call is survived', () => {
    expect(readDraft(blocked, scope(), STARTER)).toBeNull();
    expect(saveDraft(blocked, scope(), CODE, STARTER)).toBe('failed');
    expect(saveDraft(blocked, scope(), STARTER, STARTER)).toBe('cleared');
    expect(() => clearDraft(blocked, scope())).not.toThrow();
    expect(() => clearMemberDrafts(blocked, 'me-1')).not.toThrow();
  });
});

describe('the cap on stored drafts', () => {
  it(`keeps the ${MAX_DRAFTS} most recently edited drafts and drops the oldest`, () => {
    const { storage, items } = memoryStorage();
    for (let i = 0; i < MAX_DRAFTS; i += 1) saveDraft(storage, scope({ slug: `p${i}` }), CODE, STARTER, 1000 + i);
    // The oldest is edited again, so the second oldest is now the one to go.
    saveDraft(storage, scope({ slug: 'p0' }), `${CODE}#`, STARTER, 5000);
    expect(items.size).toBe(MAX_DRAFTS);

    saveDraft(storage, scope({ slug: 'new' }), CODE, STARTER, 6000);
    expect(items.size).toBe(MAX_DRAFTS);
    expect(readDraft(storage, scope({ slug: 'p1' }), STARTER)).toBeNull();
    expect(readDraft(storage, scope({ slug: 'p0' }), STARTER)).toBe(`${CODE}#`);
    expect(readDraft(storage, scope({ slug: 'p2' }), STARTER)).toBe(CODE);
    expect(readDraft(storage, scope({ slug: 'new' }), STARTER)).toBe(CODE);
  });

  it('counts the drafts of every member and leaves other keys alone', () => {
    const { storage, items } = memoryStorage();
    items.set('ics_access_token', 'token');
    items.set('ics:problem-draft:v0:me-1:two-sum:python', 'older format');
    for (let i = 0; i < MAX_DRAFTS + 5; i += 1) {
      saveDraft(storage, scope({ memberId: `m${i % 2}`, slug: `p${i}` }), CODE, STARTER, i);
    }
    expect([...items.keys()].filter((k) => k.startsWith(DRAFT_KEY_PREFIX))).toHaveLength(MAX_DRAFTS);
    expect(items.get('ics_access_token')).toBe('token');
    expect(items.get('ics:problem-draft:v0:me-1:two-sum:python')).toBe('older format');
  });

  it('an unreadable draft of another problem is removed instead of counted', () => {
    const { storage, items } = memoryStorage();
    items.set(draftKey(scope({ slug: 'broken' })), '{oops');
    expect(saveDraft(storage, scope(), CODE, STARTER)).toBe('saved');
    expect([...items.keys()]).toEqual([draftKey(scope())]);
  });
});

describe('a full storage', () => {
  const entry = (code: string) => JSON.stringify({ code, at: 0 }).length;

  it('drops the least recently edited drafts until the new one fits', () => {
    const { storage } = memoryStorage(entry(CODE) * 2 + 4);
    saveDraft(storage, scope({ slug: 'old' }), CODE, STARTER, 1);
    saveDraft(storage, scope({ slug: 'newer' }), CODE, STARTER, 2);
    expect(saveDraft(storage, scope(), CODE, STARTER, 3)).toBe('saved');
    expect(readDraft(storage, scope({ slug: 'old' }), STARTER)).toBeNull();
    expect(readDraft(storage, scope({ slug: 'newer' }), STARTER)).toBe(CODE);
    expect(readDraft(storage, scope(), STARTER)).toBe(CODE);
  });

  it('reports the failure, without throwing, when nothing can make room', () => {
    const { storage, items } = memoryStorage(10);
    items.set('other-app', '1234567890');
    expect(saveDraft(storage, scope(), CODE, STARTER)).toBe('failed');
    expect(readDraft(storage, scope(), STARTER)).toBeNull();
    expect(items.get('other-app')).toBe('1234567890');
  });

  it('a draft that no longer fits leaves the earlier one in place', () => {
    const { storage } = memoryStorage(entry(CODE) + 4);
    saveDraft(storage, scope(), CODE, STARTER, 1);
    expect(saveDraft(storage, scope(), CODE.repeat(3), STARTER, 2)).toBe('failed');
    expect(readDraft(storage, scope(), STARTER)).toBe(CODE);
  });
});

describe('clearing', () => {
  it('clearDraft removes only that draft', () => {
    const { storage } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    saveDraft(storage, scope({ slug: 'other' }), CODE, STARTER);
    clearDraft(storage, scope());
    expect(readDraft(storage, scope(), STARTER)).toBeNull();
    expect(readDraft(storage, scope({ slug: 'other' }), STARTER)).toBe(CODE);
  });

  it('clearMemberDrafts removes every draft of that member and of nobody else', () => {
    const { storage, items } = memoryStorage();
    items.set('ics_access_token', 'token');
    saveDraft(storage, scope(), CODE, STARTER);
    saveDraft(storage, scope({ slug: 'other' }), CODE, STARTER);
    // An id that starts with the same characters is another member.
    saveDraft(storage, scope({ memberId: 'me-10' }), CODE, STARTER);
    clearMemberDrafts(storage, 'me-1');
    expect([...items.keys()].sort()).toEqual([draftKey(scope({ memberId: 'me-10' })), 'ics_access_token'].sort());
  });
});

describe('createDraftSaver', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const setup = () => {
    const { storage, items } = memoryStorage();
    const outcomes: SaveOutcome[] = [];
    const saver = createDraftSaver({ storage, scope: scope(), starterCode: STARTER, onOutcome: (o) => outcomes.push(o) });
    return { storage, items, outcomes, saver, stored: () => readDraft(storage, scope(), STARTER) };
  };

  it('writes once, after the last edit of a burst', () => {
    const { saver, stored, outcomes } = setup();
    saver.schedule('a');
    vi.advanceTimersByTime(DRAFT_SAVE_DELAY_MS - 1);
    saver.schedule('ab');
    vi.advanceTimersByTime(DRAFT_SAVE_DELAY_MS - 1);
    expect(stored()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(stored()).toBe('ab');
    expect(outcomes).toEqual(['saved']);
  });

  it('flush writes the pending edit at once, and only once', () => {
    const { saver, stored, outcomes } = setup();
    saver.schedule(CODE);
    saver.flush();
    expect(stored()).toBe(CODE);
    saver.flush();
    vi.runAllTimers();
    expect(outcomes).toEqual(['saved']);
  });

  it('flush with nothing pending writes nothing', () => {
    const { saver, outcomes } = setup();
    saver.flush();
    expect(outcomes).toEqual([]);
  });

  it('saveNow writes at once and drops the pending edit', () => {
    const { saver, stored, outcomes } = setup();
    saver.schedule('typed');
    saver.saveNow(CODE);
    vi.runAllTimers();
    expect(stored()).toBe(CODE);
    expect(outcomes).toEqual(['saved']);
  });

  it('reset removes the stored draft and drops the pending edit', () => {
    const { saver, stored, outcomes, items } = setup();
    saver.saveNow(CODE);
    saver.schedule(`${CODE}#`);
    saver.reset();
    vi.runAllTimers();
    expect(stored()).toBeNull();
    expect(items.size).toBe(0);
    expect(outcomes).toEqual(['saved', 'cleared']);
  });

  it('editing back to the starter code removes the draft', () => {
    const { saver, items, outcomes } = setup();
    saver.saveNow(CODE);
    saver.schedule(STARTER);
    vi.runAllTimers();
    expect(items.size).toBe(0);
    expect(outcomes).toEqual(['saved', 'cleared']);
  });

  it('keeps working without a storage', () => {
    const outcomes: SaveOutcome[] = [];
    const saver = createDraftSaver({ storage: null, scope: scope(), starterCode: STARTER, onOutcome: (o) => outcomes.push(o) });
    saver.schedule(CODE);
    saver.flush();
    saver.saveNow(CODE);
    saver.reset();
    expect(outcomes).toEqual(['failed', 'failed', 'cleared']);
  });
});
