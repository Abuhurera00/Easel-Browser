import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });

const title = 'Easel, the browser on an infinite canvas';
const description =
  'Easel is a free, open-source web browser built on an infinite canvas. Open sites as tiles, follow links as trails and zoom out to see everything. For Windows, macOS and Linux.';
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
// Where the site is hosted, for share images. Netlify sets URL; SITE_URL overrides it.
const siteUrl = process.env.SITE_URL ?? process.env.URL ?? 'https://easel-browser.netlify.app';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title,
  description,
  applicationName: 'Easel',
  openGraph: {
    title,
    description,
    type: 'website',
    images: [{ url: `${base}/media/easel-demo-poster.jpg`, width: 1600, height: 900 }],
  },
  twitter: { card: 'summary_large_image', title, description },
};

export const viewport: Viewport = { themeColor: '#f3f3f1' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
