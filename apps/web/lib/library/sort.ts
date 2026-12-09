/** What the learning order reads from an item. */
export interface OrderableItem {
  title: string;
  difficulty: string | null;
  topics: readonly { id: string; slug: string; isPrimary: boolean; order: number | null }[];
}

const DIFFICULTY_RANK: Record<string, number> = { EASY: 0, MEDIUM: 1, HARD: 2 };

/**
 * Learning order of a list of library items: Topic.order of the item's topic
 * (pedagogical sequence across topics) → LibraryItemTopic.order within that
 * topic (manual order, nulls last) → EASY → MEDIUM → HARD → title A-Z.
 *
 * The item's topic is its primary one. When `focusedTopicId` is set (a topic
 * filter is active) the row of THAT topic is used instead, since a cross-topic
 * item can have a different order in each topic it covers.
 *
 * `topicOrder` maps a topic slug to its Topic.order.
 */
export function sortLibraryItems<T extends OrderableItem>(
  items: readonly T[],
  topicOrder: Record<string, number>,
  focusedTopicId: string | null = null,
): T[] {
  return [...items].sort((a, b) => {
    const aRow = orderingTopicOf(a, focusedTopicId);
    const bRow = orderingTopicOf(b, focusedTopicId);
    const aOrder = aRow ? topicOrder[aRow.slug] ?? 999 : 999;
    const bOrder = bRow ? topicOrder[bRow.slug] ?? 999 : 999;
    if (aOrder !== bOrder) return aOrder - bOrder;
    const aManual = aRow?.order ?? null;
    const bManual = bRow?.order ?? null;
    if (aManual !== bManual) {
      if (aManual === null) return 1;
      if (bManual === null) return -1;
      return aManual - bManual;
    }
    const aDiff = DIFFICULTY_RANK[a.difficulty ?? ''] ?? 9;
    const bDiff = DIFFICULTY_RANK[b.difficulty ?? ''] ?? 9;
    if (aDiff !== bDiff) return aDiff - bDiff;
    return a.title.localeCompare(b.title);
  });
}

/**
 * The topic row the learning order places an item under: the focused topic
 * when the item covers it, else its primary topic, else its first one.
 */
export function orderingTopicOf<T extends OrderableItem>(item: T, focusedTopicId: string | null = null): T['topics'][number] | undefined {
  return (
    (focusedTopicId ? item.topics.find((t) => t.id === focusedTopicId) : undefined) ??
    item.topics.find((t) => t.isPrimary) ??
    item.topics[0]
  );
}
