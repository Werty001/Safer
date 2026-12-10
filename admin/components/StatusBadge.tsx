import { Status } from '@chakra-ui/react';

/** A green (ok) or red dot with a label next to it. */
export default function StatusBadge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <Status.Root size="sm" colorPalette={ok ? 'green' : 'red'} whiteSpace="nowrap">
      <Status.Indicator />
      {label}
    </Status.Root>
  );
}
