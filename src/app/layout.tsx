import type { Metadata, Viewport } from 'next';
import { Inter, Playfair_Display } from 'next/font/google';
import './globals.css';
import { SWRegister } from '@/components/SWRegister';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const display = Playfair_Display({ subsets: ['latin'], variable: '--font-display' });

export const metadata: Metadata = {
  title: 'DineFlow — Smart Ordering. Faster Service. Better Business.',
  description: 'QR table ordering, kitchen display, waiter app and multi-restaurant SaaS for modern restaurants in India.',
  manifest: '/manifest.json',
  openGraph: { title: 'DineFlow', description: 'Smart Ordering. Faster Service. Better Business.', type: 'website' },
};
export const viewport: Viewport = { themeColor: '#0a1020', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${display.variable}`}>
      <body className="font-sans">
        {children}
        <SWRegister />
      </body>
    </html>
  );
}
