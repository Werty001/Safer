'use client';

import { useCallback, useMemo, useRef, useState } from 'react';

/**
 * Selected ids for a list. Ids no longer in `available` (deleted, or filtered out)
 * are ignored, so actions only ever apply to rows the admin can see.
 * `click(id, ordered, shift)` toggles one row, or with Shift selects every row between
 * the last clicked one and this one (in the order given).
 */
export function useSelection<Id extends string | number>(available: Id[]) {
  const [picked, setPicked] = useState<Set<Id>>(new Set());
  const anchor = useRef<Id | null>(null);
  const availableSet = useMemo(() => new Set(available), [available]);
  const selected = useMemo(() => [...picked].filter((id) => availableSet.has(id)), [picked, availableSet]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const isSelected = useCallback((id: Id) => selectedSet.has(id), [selectedSet]);
  const setMany = useCallback((ids: Id[], on: boolean) => {
    setPicked((cur) => {
      const next = new Set(cur);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  }, []);
  const toggle = useCallback((id: Id) => {
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const click = useCallback(
    (id: Id, ordered: Id[], shift: boolean) => {
      const from = anchor.current === null ? -1 : ordered.indexOf(anchor.current);
      const to = ordered.indexOf(id);
      if (shift && from !== -1 && to !== -1) {
        setMany(ordered.slice(Math.min(from, to), Math.max(from, to) + 1), true);
      } else {
        toggle(id);
      }
      anchor.current = id;
    },
    [setMany, toggle],
  );
  const clear = useCallback(() => {
    setPicked(new Set());
    anchor.current = null;
  }, []);

  /** Checkbox state for a group of ids: all, some or none of them selected. */
  const stateOf = useCallback(
    (ids: Id[]) => {
      const n = ids.filter((id) => selectedSet.has(id)).length;
      return { checked: ids.length > 0 && n === ids.length, indeterminate: n > 0 && n < ids.length };
    },
    [selectedSet],
  );

  return { selected, isSelected, setMany, toggle, click, clear, stateOf };
}

/**
 * Props for a table row that opens on click, and with Shift (range) or Cmd/Ctrl (toggle)
 * selects instead. Shift+mousedown is cancelled so it doesn't select text.
 */
export function rowClick(open: () => void, select: (shift: boolean) => void) {
  return {
    cursor: 'pointer',
    onMouseDown: (e: React.MouseEvent) => {
      if (e.shiftKey) e.preventDefault();
    },
    onClick: (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest('button, a, input, label, select, [role="switch"]')) return;
      if (e.shiftKey) select(true);
      else if (e.metaKey || e.ctrlKey) select(false);
      else open();
    },
  };
}
