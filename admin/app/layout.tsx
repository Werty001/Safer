import type { Metadata } from 'next';
import { Provider } from '@/components/ui/provider';
import './globals.css';

export const metadata: Metadata = {
  title: 'Safer · Admin',
  description: 'Back office for Safer, the HSE management platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // next-themes sets the light/dark class on <html> before React hydrates.
    <html lang="es-AR" suppressHydrationWarning>
      <body>
        <Provider>{children}</Provider>
      </body>
    </html>
  );
}
