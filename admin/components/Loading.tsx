import { Center, Spinner, Text, VStack } from '@chakra-ui/react';

/** A centred spinner for pages and panels that are loading. */
export default function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <Center py="16">
      <VStack gap="3">
        <Spinner size="lg" color="blue.solid" />
        <Text color="fg.muted" textStyle="sm">
          {label}
        </Text>
      </VStack>
    </Center>
  );
}
