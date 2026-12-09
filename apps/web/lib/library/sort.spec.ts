import { describe, expect, it } from 'vitest';
import { sortLibraryItems, type OrderableItem } from './sort';

const TOPIC_ORDER = { array: 1, tree: 2 };
const topic = (slug: string, isPrimary: boolean, order: number | null = null) => ({ id: `t-${slug}`, slug, isPrimary, order });
const item = (title: string, difficulty: string | null, ...topics: OrderableItem['topics'][number][]): OrderableItem => ({
  title,
  difficulty,
  topics,
});
const titles = (items: OrderableItem[]) => items.map((i) => i.title);

describe('sortLibraryItems', () => {
  it('orders by the order of the primary topic first', () => {
    const items = [item('A', 'EASY', topic('tree', true)), item('B', 'HARD', topic('array', true))];
    expect(titles(sortLibraryItems(items, TOPIC_ORDER))).toEqual(['B', 'A']);
  });

  it('orders by the manual order within the topic, items without one last', () => {
    const items = [
      item('A', 'EASY', topic('array', true)),
      item('B', 'HARD', topic('array', true, 2)),
      item('C', 'HARD', topic('array', true, 1)),
    ];
    expect(titles(sortLibraryItems(items, TOPIC_ORDER))).toEqual(['C', 'B', 'A']);
  });

  it('falls back to the difficulty ladder, then the title', () => {
    const items = [
      item('Zeta', 'EASY', topic('array', true)),
      item('Beta', 'HARD', topic('array', true)),
      item('Alpha', 'MEDIUM', topic('array', true)),
      item('Alpha', 'EASY', topic('array', true)),
      item('Unrated', null, topic('array', true)),
    ];
    expect(sortLibraryItems(items, TOPIC_ORDER).map((i) => `${i.title}:${i.difficulty}`)).toEqual([
      'Alpha:EASY', 'Zeta:EASY', 'Alpha:MEDIUM', 'Beta:HARD', 'Unrated:null',
    ]);
  });

  it('puts items without a topic, or with a topic of unknown order, last', () => {
    const items = [item('A', 'EASY'), item('B', 'EASY', topic('graph', true)), item('C', 'HARD', topic('tree', true))];
    expect(titles(sortLibraryItems(items, TOPIC_ORDER))).toEqual(['C', 'A', 'B']);
  });

  it('uses the first topic when none is marked primary', () => {
    const items = [item('A', 'EASY', topic('tree', false), topic('array', false)), item('B', 'EASY', topic('array', false))];
    expect(titles(sortLibraryItems(items, TOPIC_ORDER))).toEqual(['B', 'A']);
  });

  it('uses the row of the focused topic when a topic is focused', () => {
    const items = [
      item('A', 'EASY', topic('array', true, 1), topic('tree', false, 5)),
      item('B', 'EASY', topic('tree', true, 2)),
      item('C', 'EASY', topic('array', true, 3)),
    ];
    expect(titles(sortLibraryItems(items, TOPIC_ORDER))).toEqual(['A', 'C', 'B']);
    // Under `tree`, A sits at 5 and B at 2; C does not cover it and keeps its primary row.
    expect(titles(sortLibraryItems(items, TOPIC_ORDER, 't-tree'))).toEqual(['C', 'B', 'A']);
  });

  it('returns a new array and leaves the input as it was', () => {
    const items = [item('B', 'EASY', topic('array', true)), item('A', 'EASY', topic('array', true))];
    expect(sortLibraryItems(items, TOPIC_ORDER)).not.toBe(items);
    expect(titles(items)).toEqual(['B', 'A']);
  });
});
