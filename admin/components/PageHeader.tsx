import { Flex, Heading, Text } from '@chakra-ui/react';

/** Page title, an optional line under it, and buttons on the right. */
export default function PageHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <Flex align="flex-start" gap="4" wrap="wrap" mb="4">
      <div style={{ flex: 1, minWidth: 0 }}>
        <Heading size="xl">
          {title}
        </Heading>
        {description && (
          <Text color="fg.muted" mt="1" textStyle="sm">
            {description}
          </Text>
        )}
      </div>
      {actions && (
        <Flex gap="2" wrap="wrap">
          {actions}
        </Flex>
      )}
    </Flex>
  );
}
