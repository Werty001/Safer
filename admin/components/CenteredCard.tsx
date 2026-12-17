import { Card, Flex, Heading, Stack, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import Logo from './Logo';
import { ColorModeButton } from './ui/color-mode';

/** A small card in the middle of the page (login, password reset). */
export default function CenteredCard({ title, children }: { title: string; children: React.ReactNode }) {
  const t = useTranslations('common');
  return (
    <Flex minHeight="100vh" align="center" justify="center" p="4" bg="bg.subtle" position="relative">
      <Flex position="absolute" top="3" right="3">
        <ColorModeButton />
      </Flex>
      <Card.Root width="full" maxWidth="400px">
        <Card.Header>
          <Logo height={40} />
          <Text fontSize="sm" color="fg.muted">
            {t('adminName')}
          </Text>
          <Heading size="lg">{title}</Heading>
        </Card.Header>
        <Card.Body>
          <Stack gap="4">{children}</Stack>
        </Card.Body>
      </Card.Root>
    </Flex>
  );
}
