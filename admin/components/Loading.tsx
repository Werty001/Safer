import { useTranslations } from 'next-intl';
import { Center, Spinner, Text, VStack } from '@chakra-ui/react';

/** A centred spinner for pages and panels that are loading. */
export default function Loading({ label }: { label?: string }) {
  const t = useTranslations('common');
  return (
    <Center py="16">
      <VStack gap="3">
        <Spinner size="lg" color="blue.solid" />
        <Text color="fg.muted" textStyle="sm">
          {label ?? t('loading')}
        </Text>
      </VStack>
    </Center>
  );
}
