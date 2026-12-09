import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUBMISSION_CODE_MAX_LENGTH } from '@ics-select/shared';
import {
  DRAFT_KEY_PREFIX,
  DRAFT_SAVE_DELAY_MS,
  MAX_DRAFTS,
  MAX_EVICTIONS,
  clearDraft,
  clearMemberDrafts,
  createDraftSaver,
  discardMemberDrafts,
  draftKey,
  readDraft,
  saveDraft,
  starterMark,
  type DraftScope,
  type DraftStorage,
  type SaveOutcome,
} from './draft-storage';

const STARTER = 'def two_sum(nums, target):\n    pass';
const CODE = 'def two_sum(nums, target):\n    return [0, 1]';
const scope = (o: Partial<DraftScope> = {}): DraftScope => ({ memberId: 'me-1', slug: 'two-sum', language: 'python', ...o });

/** The code of the stored draft, or null. */
const read = (storage: DraftStorage | null, sc: DraftScope | null, starter: string) =>
  readDraft(storage, sc, starter)?.code ?? null;

/** In-memory Web Storage. `capacity` is the total of characters it accepts, keys included. */
function memoryStorage(capacity = Infinity) {
  const items = new Map<string, string>();
  const used = (except: string) => [...items].reduce((n, [k, v]) => (k === except ? n : n + k.length + v.length), 0);
  const storage: DraftStorage = {
    get length() {
      return items.size;
    },
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => {
      if (used(k) + k.length + v.length > capacity) throw new DOMException('full', 'QuotaExceededError');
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
    expect(read(storage, scope(), STARTER)).toBeNull();
    expect(saveDraft(storage, scope(), CODE, STARTER)).toBe('saved');
    expect(read(storage, scope(), STARTER)).toBe(CODE);
  });

  it('keeps one draft per key: a later save replaces the earlier one', () => {
    const { storage, items } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    saveDraft(storage, scope(), `${CODE}  # again`, STARTER);
    expect(items.size).toBe(1);
    expect(read(storage, scope(), STARTER)).toBe(`${CODE}  # again`);
  });

  it('another member, problem or language does not see the draft', () => {
    const { storage } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    expect(read(storage, scope({ memberId: 'me-2' }), STARTER)).toBeNull();
    expect(read(storage, scope({ slug: 'group-anagrams' }), STARTER)).toBeNull();
    expect(read(storage, scope({ language: 'go' }), STARTER)).toBeNull();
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
    expect(read(storage, scope(), CODE)).toBeNull();
    expect(items.size).toBe(0);
  });

  it('code longer than a submission can hold is not stored, and the earlier draft stays', () => {
    const { storage } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    expect(saveDraft(storage, scope(), 'x'.repeat(SUBMISSION_CODE_MAX_LENGTH + 1), STARTER)).toBe('too-long');
    expect(read(storage, scope(), STARTER)).toBe(CODE);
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
    expect(read(storage, scope(), STARTER)).toBeNull();
    expect(items.size).toBe(0);
    expect(saveDraft(storage, scope(), CODE, STARTER)).toBe('saved');
  });

  it('a stored draft longer than the limit reads as no draft', () => {
    const { storage, items } = memoryStorage();
    items.set(draftKey(scope()), JSON.stringify({ code: 'x'.repeat(SUBMISSION_CODE_MAX_LENGTH + 1), at: 1 }));
    expect(read(storage, scope(), STARTER)).toBeNull();
  });

  it('without a storage or a member nothing is stored and nothing throws', () => {
    const { storage, items } = memoryStorage();
    expect(saveDraft(null, scope(), CODE, STARTER)).toBe('failed');
    expect(saveDraft(storage, null, CODE, STARTER)).toBe('failed');
    expect(items.size).toBe(0);
    expect(read(null, scope(), STARTER)).toBeNull();
    expect(read(storage, null, STARTER)).toBeNull();
    expect(saveDraft(null, null, STARTER, STARTER)).toBe('cleared');
    expect(clearDraft(null, scope())).toBe(true);
  });

  it('a draft that could not be removed is not reported as cleared', () => {
    const { storage, items } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    storage.removeItem = () => {
      throw new Error('refused');
    };
    expect(saveDraft(storage, scope(), STARTER, STARTER)).toBe('failed');
    expect(saveDraft(blocked, scope(), STARTER, STARTER)).toBe('failed');
    expect(items.size).toBe(1);

    const outcomes: SaveOutcome[] = [];
    createDraftSaver({ storage, scope: scope(), starterCode: STARTER, onOutcome: (o) => outcomes.push(o) }).reset();
    expect(outcomes).toEqual(['failed']);
  });

  it('a storage that throws on every call is survived', () => {
    expect(read(blocked, scope(), STARTER)).toBeNull();
    expect(saveDraft(blocked, scope(), CODE, STARTER)).toBe('failed');
    expect(clearDraft(blocked, scope())).toBe(false);
    expect(() => clearMemberDrafts(blocked, 'me-1')).not.toThrow();
  });
});

describe('the cap on stored drafts', () => {
  it(`keeps the ${MAX_DRAFTS} most recently edited drafts and drops the oldest`, () => {
    const { storage, items } = memoryStorage();
    for (let i = 0; i < MAX_DRAFTS; i += 1) saveDraft(storage, scope({ slug: `p${i}` }), CODE, STARTER, { now: 1000 + i });
    // The oldest is edited again, so the second oldest is now the one to go.
    saveDraft(storage, scope({ slug: 'p0' }), `${CODE}#`, STARTER, { now: 5000 });
    expect(items.size).toBe(MAX_DRAFTS);

    saveDraft(storage, scope({ slug: 'new' }), CODE, STARTER, { now: 6000 });
    expect(items.size).toBe(MAX_DRAFTS);
    expect(read(storage, scope({ slug: 'p1' }), STARTER)).toBeNull();
    expect(read(storage, scope({ slug: 'p0' }), STARTER)).toBe(`${CODE}#`);
    expect(read(storage, scope({ slug: 'p2' }), STARTER)).toBe(CODE);
    expect(read(storage, scope({ slug: 'new' }), STARTER)).toBe(CODE);
  });

  it('counts the drafts of every member and leaves other keys alone', () => {
    const { storage, items } = memoryStorage();
    items.set('ics_access_token', 'token');
    items.set('ics:problem-draft:v0:me-1:two-sum:python', 'older format');
    for (let i = 0; i < MAX_DRAFTS + 5; i += 1) {
      saveDraft(storage, scope({ memberId: `m${i % 2}`, slug: `p${i}` }), CODE, STARTER, { now: i });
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
  const size = (sc: DraftScope, code: string) =>
    draftKey(sc).length + JSON.stringify({ code, at: 0, starter: starterMark(STARTER) }).length;
  const drafts = (items: Map<string, string>) => [...items.keys()].filter((k) => k.startsWith(DRAFT_KEY_PREFIX));
  const full = () => new DOMException('full', 'QuotaExceededError');

  it('drops the least recently edited draft so the new one fits', () => {
    const { storage } = memoryStorage(size(scope({ slug: 'aaa' }), CODE) * 2 + 4);
    saveDraft(storage, scope({ slug: 'old' }), CODE, STARTER, { now: 1 });
    saveDraft(storage, scope({ slug: 'mid' }), CODE, STARTER, { now: 2 });
    expect(saveDraft(storage, scope({ slug: 'new' }), CODE, STARTER, { now: 3 })).toBe('saved');
    expect(read(storage, scope({ slug: 'old' }), STARTER)).toBeNull();
    expect(read(storage, scope({ slug: 'mid' }), STARTER)).toBe(CODE);
    expect(read(storage, scope({ slug: 'new' }), STARTER)).toBe(CODE);
  });

  it('removes only as many drafts as the new one needs', () => {
    const one = size(scope({ slug: 'p0' }), CODE);
    const { storage, items } = memoryStorage(one * 6);
    for (let i = 0; i < 6; i += 1) saveDraft(storage, scope({ slug: `p${i}` }), CODE, STARTER, { now: i });
    // About twice the size of one stored draft: two make room, four stay.
    const twice = `${CODE}${'#'.repeat(one - 4)}`;
    expect(saveDraft(storage, scope({ slug: 'p9' }), twice, STARTER, { now: 9 })).toBe('saved');
    expect(drafts(items).sort()).toEqual(['p2', 'p3', 'p4', 'p5', 'p9'].map((slug) => draftKey(scope({ slug }))));
  });

  it('room held by something else: the save fails and every draft stays', () => {
    const { storage, items } = memoryStorage();
    for (let i = 0; i < 5; i += 1) saveDraft(storage, scope({ slug: `p${i}` }), CODE, STARTER, { now: i });
    // Another use of the storage holds the rest of the room.
    items.set('other-app', 'x'.repeat(1000));
    const before = new Map(items);
    let capacity = 0;
    for (const [k, v] of items) capacity += k.length + v.length;
    const { setItem } = storage;
    storage.setItem = (k, v) => {
      let used = k.length + v.length;
      for (const [key, value] of items) if (key !== k) used += key.length + value.length;
      if (used > capacity) throw full();
      setItem(k, v);
    };
    // Larger than the drafts one save may remove.
    const large = `${CODE}${'#'.repeat(size(scope(), CODE) * MAX_EVICTIONS)}`;
    expect(saveDraft(storage, scope(), large, STARTER, { now: 9 })).toBe('failed');
    expect(drafts(items)).toHaveLength(5);
    expect(new Map(items)).toEqual(before);
  });

  it(`never removes more than ${MAX_EVICTIONS} drafts for one save`, () => {
    const one = size(scope({ slug: 'p0' }), CODE);
    const { storage, items } = memoryStorage(one * 8);
    for (let i = 0; i < 8; i += 1) saveDraft(storage, scope({ slug: `p${i}` }), CODE, STARTER, { now: i });
    const large = `${CODE}${'#'.repeat(one * (MAX_EVICTIONS + 1))}`;
    expect(saveDraft(storage, scope({ slug: 'p9' }), large, STARTER, { now: 9 })).toBe('failed');
    expect(drafts(items)).toHaveLength(8);
  });

  it('a storage that refuses every write: nothing is removed', () => {
    const { storage, items } = memoryStorage();
    for (let i = 0; i < 5; i += 1) saveDraft(storage, scope({ slug: `p${i}` }), CODE, STARTER, { now: i });
    saveDraft(storage, scope(), CODE, STARTER, { now: 6 });
    const before = new Map(items);
    storage.setItem = () => {
      throw full();
    };
    expect(saveDraft(storage, scope(), `${CODE}#`, STARTER, { now: 7 })).toBe('failed');
    expect(saveDraft(storage, scope({ slug: 'new' }), CODE, STARTER, { now: 8 })).toBe('failed');
    expect(new Map(items)).toEqual(before);
  });

  it('a write that still fails after room was made puts the removed drafts back', () => {
    const { storage, items } = memoryStorage();
    for (let i = 0; i < 3; i += 1) saveDraft(storage, scope({ slug: `p${i}` }), CODE, STARTER, { now: i });
    const before = new Map(items);
    const { setItem } = storage;
    const refused = draftKey(scope());
    storage.setItem = (k, v) => {
      if (k === refused) throw full();
      setItem(k, v);
    };
    expect(saveDraft(storage, scope(), CODE, STARTER, { now: 9 })).toBe('failed');
    expect(new Map(items)).toEqual(before);
  });

  it('reports the failure, without throwing, when there is no draft to make room', () => {
    const { storage, items } = memoryStorage(20);
    items.set('other-app', '1234567890');
    expect(saveDraft(storage, scope(), CODE, STARTER)).toBe('failed');
    expect(read(storage, scope(), STARTER)).toBeNull();
    expect(items.get('other-app')).toBe('1234567890');
  });

  it('a draft that no longer fits leaves the earlier one in place', () => {
    const { storage } = memoryStorage(size(scope(), CODE) + 4);
    saveDraft(storage, scope(), CODE, STARTER, { now: 1 });
    expect(saveDraft(storage, scope(), CODE.repeat(3), STARTER, { now: 2 })).toBe('failed');
    expect(read(storage, scope(), STARTER)).toBe(CODE);
  });
});

describe('a draft and the starter code it was written against', () => {
  const NEW_STARTER = 'def two_sum(nums: list[int], target: int) -> list[int]:\n    pass';

  it('a draft read with the same starter code is current', () => {
    const { storage } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER, { now: 5 });
    expect(readDraft(storage, scope(), STARTER)).toEqual({ code: CODE, at: 5, staleStarter: false, starter: starterMark(STARTER) });
  });

  it('a draft read after the starter code changed says so', () => {
    const { storage } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    expect(readDraft(storage, scope(), NEW_STARTER)).toMatchObject({ code: CODE, staleStarter: true });
  });

  it('an entry stored without the starter code counts as current', () => {
    const { storage, items } = memoryStorage();
    items.set(draftKey(scope()), JSON.stringify({ code: CODE, at: 1 }));
    expect(readDraft(storage, scope(), NEW_STARTER)).toEqual({ code: CODE, at: 1, staleStarter: false, starter: undefined });
  });

  it('editing a draft of an earlier starter code keeps it recorded as such, until acknowledged or reset', () => {
    const { storage } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    const stored = readDraft(storage, scope(), NEW_STARTER)!;
    const saver = createDraftSaver({ storage, scope: scope(), starterCode: NEW_STARTER, writtenAgainst: stored.starter });
    saver.saveNow(`${CODE}#`);
    expect(readDraft(storage, scope(), NEW_STARTER)).toMatchObject({ code: `${CODE}#`, staleStarter: true });

    saver.acknowledgeStarter();
    saver.saveNow(`${CODE}##`);
    expect(readDraft(storage, scope(), NEW_STARTER)).toMatchObject({ code: `${CODE}##`, staleStarter: false });

    const again = createDraftSaver({ storage, scope: scope(), starterCode: NEW_STARTER, writtenAgainst: stored.starter });
    again.reset();
    again.saveNow(CODE);
    expect(readDraft(storage, scope(), NEW_STARTER)).toMatchObject({ staleStarter: false });
  });

  it('starterMark differs for different starter codes and is short', () => {
    expect(starterMark(STARTER)).not.toBe(starterMark(NEW_STARTER));
    expect(starterMark(STARTER)).toBe(starterMark(STARTER));
    expect(starterMark('x'.repeat(10_000)).length).toBeLessThanOrEqual(8);
  });
});

describe('two tabs on the same problem', () => {
  it('a tab at the starter code does not remove a draft another tab wrote after it loaded', () => {
    const { storage } = memoryStorage();
    let clock = 100;
    const options = { storage, scope: scope(), starterCode: STARTER, now: () => clock };
    const idle = createDraftSaver(options);
    const writer = createDraftSaver(options);

    clock = 200;
    writer.saveNow(CODE);
    // The idle tab types a character and deletes it: its code is the starter code again.
    clock = 300;
    idle.saveNow(STARTER);
    expect(read(storage, scope(), STARTER)).toBe(CODE);
  });

  it('a tab removes the draft it wrote or loaded itself when its code returns to the starter', () => {
    const { storage, items } = memoryStorage();
    let clock = 100;
    const options = { storage, scope: scope(), starterCode: STARTER, now: () => clock };
    const tab = createDraftSaver(options);
    clock = 200;
    tab.saveNow(CODE);
    clock = 300;
    tab.saveNow(STARTER);
    expect(items.size).toBe(0);

    // A draft that was already there when the tab loaded is its own too.
    saveDraft(storage, scope(), CODE, STARTER, { now: 350 });
    clock = 400;
    const later = createDraftSaver(options);
    clock = 500;
    later.saveNow(STARTER);
    expect(items.size).toBe(0);
  });

  it('Reset removes the draft whichever tab wrote it', () => {
    const { storage, items } = memoryStorage();
    let clock = 100;
    const options = { storage, scope: scope(), starterCode: STARTER, now: () => clock };
    const idle = createDraftSaver(options);
    clock = 200;
    createDraftSaver(options).saveNow(CODE);
    idle.reset();
    expect(items.size).toBe(0);
  });

  it('without a known load time the starter code removes the draft', () => {
    const { storage, items } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER, { now: 500 });
    expect(saveDraft(storage, scope(), STARTER, STARTER, { now: 100 })).toBe('cleared');
    expect(items.size).toBe(0);
  });
});

describe('clearing', () => {
  it('clearDraft removes only that draft', () => {
    const { storage } = memoryStorage();
    saveDraft(storage, scope(), CODE, STARTER);
    saveDraft(storage, scope({ slug: 'other' }), CODE, STARTER);
    clearDraft(storage, scope());
    expect(read(storage, scope(), STARTER)).toBeNull();
    expect(read(storage, scope({ slug: 'other' }), STARTER)).toBe(CODE);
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
    return { storage, items, outcomes, saver, stored: () => read(storage, scope(), STARTER) };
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

  it('saves when nobody listens to the outcome', () => {
    const { storage } = memoryStorage();
    const saver = createDraftSaver({ storage, scope: scope(), starterCode: STARTER });
    saver.saveNow(CODE);
    expect(read(storage, scope(), STARTER)).toBe(CODE);
    saver.schedule(`${CODE}#`);
    vi.runAllTimers();
    expect(read(storage, scope(), STARTER)).toBe(`${CODE}#`);
    saver.reset();
    expect(read(storage, scope(), STARTER)).toBeNull();
  });

  it('cancel drops the pending edit without writing it', () => {
    const { saver, stored, outcomes } = setup();
    saver.schedule(CODE);
    saver.cancel();
    saver.flush();
    vi.runAllTimers();
    expect(stored()).toBeNull();
    expect(outcomes).toEqual([]);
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

describe('discardMemberDrafts (signing out)', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('removes the stored drafts and drops the edit still waiting, so a later flush writes nothing back', () => {
    const { storage, items } = memoryStorage();
    const outcomes: SaveOutcome[] = [];
    const saver = createDraftSaver({ storage, scope: scope(), starterCode: STARTER, onOutcome: (o) => outcomes.push(o) });
    saver.saveNow(CODE);
    saveDraft(storage, scope({ slug: 'other' }), CODE, STARTER);
    saver.schedule(`${CODE}  # typed just before signing out`);

    discardMemberDrafts(storage, 'me-1');
    expect(items.size).toBe(0);
    // What the page does while it is being left.
    saver.flush();
    vi.runAllTimers();
    expect(items.size).toBe(0);
    expect(outcomes).toEqual(['saved']);
  });

  it('called again before leaving, it also drops what was typed in between', () => {
    const { storage, items } = memoryStorage();
    const saver = createDraftSaver({ storage, scope: scope(), starterCode: STARTER });
    discardMemberDrafts(storage, 'me-1');
    saver.schedule(CODE);
    vi.advanceTimersByTime(DRAFT_SAVE_DELAY_MS);
    saver.schedule(`${CODE}#`);
    expect(items.size).toBe(1);

    discardMemberDrafts(storage, 'me-1');
    saver.flush();
    vi.runAllTimers();
    expect(items.size).toBe(0);
  });

  it('leaves the drafts and the pending edits of another member alone', () => {
    const { storage } = memoryStorage();
    const other = createDraftSaver({ storage, scope: scope({ memberId: 'me-2' }), starterCode: STARTER });
    saveDraft(storage, scope({ memberId: 'me-2', slug: 'kept' }), CODE, STARTER);
    other.schedule(CODE);

    discardMemberDrafts(storage, 'me-1');
    vi.runAllTimers();
    expect(read(storage, scope({ memberId: 'me-2' }), STARTER)).toBe(CODE);
    expect(read(storage, scope({ memberId: 'me-2', slug: 'kept' }), STARTER)).toBe(CODE);
  });

  it('works without a storage', () => {
    const saver = createDraftSaver({ storage: null, scope: scope(), starterCode: STARTER });
    saver.schedule(CODE);
    expect(() => discardMemberDrafts(null, 'me-1')).not.toThrow();
    saver.cancel();
  });
});
