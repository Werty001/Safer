'use client';

import { IconButton } from '@chakra-ui/react';
import { ThemeProvider, useTheme, type ThemeProviderProps } from 'next-themes';
import { useSyncExternalStore } from 'react';
import { LuMoon, LuSun } from 'react-icons/lu';

/** Light/dark mode, remembered per browser and following the OS until the user picks one. */
export function ColorModeProvider(props: ThemeProviderProps) {
  return <ThemeProvider attribute="class" disableTransitionOnChange defaultTheme="system" enableSystem {...props} />;
}

export function useColorMode() {
  const { resolvedTheme, setTheme } = useTheme();
  const colorMode: 'light' | 'dark' = resolvedTheme === 'dark' ? 'dark' : 'light';
  return { colorMode, setColorMode: setTheme, toggleColorMode: () => setTheme(colorMode === 'dark' ? 'light' : 'dark') };
}

// True only in the browser after hydration, so the icon never mismatches the server render.
const subscribe = () => () => {};
function useMounted() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

export function ColorModeButton() {
  const { colorMode, toggleColorMode } = useColorMode();
  const mounted = useMounted();
  // The server can't know the mode, so the label is neutral until the browser takes over.
  const label = !mounted ? 'Toggle colour mode' : colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <IconButton onClick={toggleColorMode} variant="ghost" size="sm" aria-label={label} title={label}>
      {mounted && colorMode === 'dark' ? <LuSun /> : <LuMoon />}
    </IconButton>
  );
}
