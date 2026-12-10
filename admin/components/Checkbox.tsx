'use client';

import { Checkbox as C } from '@chakra-ui/react';
import { useRef } from 'react';

/**
 * Row/selection checkbox. `onToggle(shift)` tells whether Shift was held, for range
 * selection. Clicks don't reach the row underneath (which opens the edit page).
 */
export default function Checkbox({
  checked,
  indeterminate = false,
  onToggle,
  label,
  disabled = false,
  title,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onToggle: (shift: boolean) => void;
  /** Accessible name. */
  label: string;
  disabled?: boolean;
  title?: string;
}) {
  const shift = useRef(false);
  return (
    <C.Root
      size="sm"
      title={title}
      disabled={disabled}
      checked={indeterminate && !checked ? 'indeterminate' : checked}
      onPointerDown={(e) => {
        shift.current = e.shiftKey;
      }}
      onCheckedChange={() => {
        onToggle(shift.current);
        shift.current = false;
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <C.HiddenInput aria-label={label} />
      <C.Control />
    </C.Root>
  );
}
