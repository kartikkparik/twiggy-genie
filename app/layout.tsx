import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Twiggy Genie — order food from any AI assistant',
  description:
    'Twiggy Genie is a food delivery agent over MCP. Order safely with diet and allergen guardrails, confirmation ids and live tracking.',
};

export const viewport: Viewport = {
  themeColor: '#fc8019',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
