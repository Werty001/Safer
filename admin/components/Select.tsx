import { NativeSelect } from '@chakra-ui/react';

/** A plain dropdown (native <select>), styled. */
export default function Select({
  value,
  onChange,
  children,
  label,
  disabled,
  width,
}: {
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
  label?: string;
  disabled?: boolean;
  width?: string;
}) {
  return (
    <NativeSelect.Root size="sm" width={width ?? '180px'} flexShrink={0} disabled={disabled}>
      <NativeSelect.Field aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </NativeSelect.Field>
      <NativeSelect.Indicator />
    </NativeSelect.Root>
  );
}
