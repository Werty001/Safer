import { createSystem, defaultConfig, defineConfig } from '@chakra-ui/react';

// Safer palette: deep green for safety, amber for warnings, red for hazards. Placeholder until the brand is defined.
const config = defineConfig({
  theme: {
    tokens: {
      fonts: {
        heading: { value: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
        body: { value: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
      },
    },
    semanticTokens: {
      colors: {
        bg: {
          DEFAULT: { value: { _light: '#FFFFFF', _dark: '#14201B' } },
          subtle: { value: { _light: '#F3F6F4', _dark: '#1B2B24' } },
          muted: { value: { _light: '#E5ECE8', _dark: '#27392F' } },
          emphasized: { value: { _light: '#D3DDD7', _dark: '#33473C' } },
          panel: { value: { _light: '#FFFFFF', _dark: '#1F3027' } },
        },
        fg: {
          DEFAULT: { value: { _light: '#14201B', _dark: '#FFFFFF' } },
          muted: { value: { _light: '#4A5A52', _dark: '#C3D0C9' } },
        },
        border: { DEFAULT: { value: { _light: '#D3DDD7', _dark: '#33473C' } } },
        blue: {
          solid: { value: { _light: '#1B7F5A', _dark: '#1B7F5A' } },
          contrast: { value: { _light: '#FFFFFF', _dark: '#FFFFFF' } },
          fg: { value: { _light: '#1B7F5A', _dark: '#5FD0A2' } },
          emphasized: { value: { _light: '#156849', _dark: '#156849' } },
          focusRing: { value: { _light: '#1B7F5A', _dark: '#5FD0A2' } },
        },
      },
    },
  },
  globalCss: {
    'html, body': { bg: 'bg', color: 'fg' },
    '.chakra-heading': { fontWeight: '700' },
    '.chakra-button': { fontWeight: '600' },
  },
});

export const system = createSystem(defaultConfig, config);
