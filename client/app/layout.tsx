import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import ClientShell from '../src/components/ClientShell';
import '../src/index.css';

export const metadata: Metadata = {
  title: 'ARISE',
  description: 'Your strength training system.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Rajdhani:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body><ClientShell>{children}</ClientShell></body>
    </html>
  );
}
