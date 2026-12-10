'use client';

import { HStack, Spinner, Switch } from '@chakra-ui/react';
import { useState } from 'react';

/**
 * An on/off switch for things like "enabled". `onChange` may be async: the switch shows
 * a spinner and stays put until it finishes. Clicks don't reach a clickable row underneath.
 */
export default function Toggle({
  checked,
  onChange,
  label,
  showLabel = false,
  disabled = false,
  size = 'sm',
}: {
  checked: boolean;
  onChange: (next: boolean) => Promise<unknown> | void;
  label: string;
  showLabel?: boolean;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const [busy, setBusy] = useState(false);
  return (
    <HStack gap="2" onClick={(e) => e.stopPropagation()} display="inline-flex">
      <Switch.Root
        size={size}
        colorPalette="green"
        checked={checked}
        disabled={disabled || busy}
        onCheckedChange={async (e) => {
          setBusy(true);
          try {
            await onChange(e.checked);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Switch.HiddenInput aria-label={label} />
        <Switch.Control />
        {showLabel && <Switch.Label>{label}</Switch.Label>}
      </Switch.Root>
      {busy && <Spinner size="xs" />}
    </HStack>
  );
}
