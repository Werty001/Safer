import { Box, Card, Flex, Heading, Stack, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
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
          <Box bg="white" borderRadius="md" p="2" mb="2" width="fit-content">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt={t('logoAlt')} width={180} height={70} style={{ display: 'block', height: 'auto' }} />
          </Box>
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
