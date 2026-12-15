'use client';

import { Button, HStack, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

export type BulkAction = {
  label: string;
  run: () => Promise<void> | void;
  /** Ask "Are you sure?" first, with this text. */
  confirm?: string;
  danger?: boolean;
  disabled?: boolean;
};

/** "N selected" plus the actions that apply to them. Hidden when nothing is selected. */
export default function BulkBar({
  count,
  noun,
  actions,
  onClear,
  extra,
}: {
  count: number;
  /** e.g. ["point", "points"] */
  noun: [string, string];
  actions: BulkAction[];
  onClear: () => void;
  /** More controls, e.g. a "move to road" select. */
  extra?: React.ReactNode;
}) {
  const [confirming, setConfirming] = useState<BulkAction | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const t = useTranslations('bulkBar');
  if (count === 0) return null;

  async function run(a: BulkAction) {
    setRunning(a.label);
    try {
      await a.run();
    } finally {
      setRunning(null);
      setConfirming(null);
    }
  }

  return (
    <HStack
      role="toolbar"
      aria-label={t('toolbar')}
      // Floats at the bottom of the screen, so selecting rows never moves the list.
      position="fixed"
      bottom="4"
      left="calc(200px + 1.5rem)"
      right="6"
      boxShadow="lg"
      zIndex="sticky"
      wrap="wrap"
      gap="2"
      px="3"
      py="2"
      my="3"
      borderRadius="l2"
      minHeight="44px"
      bg="blue.subtle"
      borderWidth="1px"
      borderColor="blue.muted"
    >
      <Text fontWeight="semibold" me="1">
        {t('selected', { count, noun: count === 1 ? noun[0] : noun[1] })}
      </Text>
      {confirming ? (
        <>
          <Text>{confirming.confirm}</Text>
          <Button size="xs" colorPalette="red" loading={running !== null} onClick={() => run(confirming)}>
            {t('confirmYes', { action: confirming.label.toLowerCase() })}
          </Button>
          <Button size="xs" variant="outline" onClick={() => setConfirming(null)}>
            {t('cancel')}
          </Button>
        </>
      ) : (
        <>
          {actions.map((a) => (
            <Button
              key={a.label}
              size="xs"
              variant={a.danger ? 'outline' : 'surface'}
              colorPalette={a.danger ? 'red' : 'gray'}
              loading={running === a.label}
              disabled={running !== null || a.disabled}
              onClick={() => (a.confirm ? setConfirming(a) : run(a))}
            >
              {a.label}
            </Button>
          ))}
          {extra}
        </>
      )}
      <Button size="xs" variant="ghost" ms="auto" onClick={onClear}>
        {t('clear')}
      </Button>
    </HStack>
  );
}
