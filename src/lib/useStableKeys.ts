import { useRef } from 'react';

let nextKey = 0;

/**
 * React keys for a list whose items have no id (invoice draft lines), so that removing one item removes *its* row
 * rather than the last one. Items are matched by object identity; when the list keeps its length, an item that was
 * replaced (edited) keeps the key of its position.
 */
export function useStableKeys(items: readonly object[]): string[] {
  const previous = useRef<{ items: readonly object[]; keys: string[] }>({ items: [], keys: [] });
  const last = previous.current;
  if (last.items !== items) {
    const sameLength = last.items.length === items.length;
    const unused = new Set(last.keys);
    const keys = items.map((item, index) => {
      const from = sameLength ? index : last.items.findIndex((other, i) => other === item && unused.has(last.keys[i]));
      const key = from >= 0 ? last.keys[from] : `row-${nextKey++}`;
      unused.delete(key);
      return key;
    });
    previous.current = { items, keys };
  }
  return previous.current.keys;
}
