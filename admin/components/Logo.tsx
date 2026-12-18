import { Box, Image } from '@chakra-ui/react';

/** The Safer logo. The navy wordmark turns white in dark mode so it stays readable. Height in pixels; width follows. */
export default function Logo({ height = 32 }: { height?: number }) {
  const size = { height: `${height}px`, width: 'auto', draggable: false } as const;
  return (
    <Box as="span" display="inline-flex" flexShrink={0}>
      <Image src="/brand/logo.png" alt="Safer" {...size} _dark={{ display: 'none' }} />
      <Image src="/brand/logo-dark.png" alt="Safer" {...size} display="none" _dark={{ display: 'block' }} />
    </Box>
  );
}
