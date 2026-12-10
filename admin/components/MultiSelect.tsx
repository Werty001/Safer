'use client';

import { createListCollection, Portal, Select } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';

export type Option = { value: string; label: string; hint?: string };

/** A dropdown where several options can be picked (or none). */
export default function MultiSelect({
  options,
  value,
  onChange,
  placeholder,
  disabled = false,
  width = '240px',
  label,
}: {
  options: Option[];
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Width of the closed dropdown (e.g. '100%' inside forms). */
  width?: string;
  /** Accessible name. */
  label?: string;
}) {
  const t = useTranslations('common');
  const collection = useMemo(() => createListCollection({ items: options }), [options]);
  const picked = options.filter((o) => value.includes(o.value));
  const summary = picked.length <= 2 ? picked.map((o) => o.label).join(', ') : t('nSelected', { count: picked.length });
  return (
    <Select.Root
      multiple
      size="sm"
      collection={collection}
      value={value}
      onValueChange={(e) => onChange(e.value)}
      disabled={disabled}
      width={width}
      positioning={{ sameWidth: false }}
    >
      <Select.HiddenSelect aria-label={label ?? placeholder ?? t('select')} />
      <Select.Control>
        <Select.Trigger>
          <Select.ValueText placeholder={placeholder ?? t('select')}>{picked.length ? summary : undefined}</Select.ValueText>
        </Select.Trigger>
        <Select.IndicatorGroup>
          {picked.length > 0 && <Select.ClearTrigger />}
          <Select.Indicator />
        </Select.IndicatorGroup>
      </Select.Control>
      <Portal>
        <Select.Positioner>
          <Select.Content minWidth="260px" maxHeight="320px">
            {collection.items.map((o) => (
              <Select.Item item={o} key={o.value}>
                <Select.ItemText>
                  {o.label}
                  {o.hint && (
                    <span style={{ display: 'block', fontSize: 12, opacity: 0.65 }}>{o.hint}</span>
                  )}
                </Select.ItemText>
                <Select.ItemIndicator />
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Positioner>
      </Portal>
    </Select.Root>
  );
}
