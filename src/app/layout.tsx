import type { Metadata, Viewport } from 'next';
import { ServiceWorker } from '@/components/ServiceWorker';
import './globals.css';

export const metadata: Metadata = {
  title: 'Голосовые списки',
  description: 'Дела и покупки, которыми можно управлять голосом',
  applicationName: 'Голосовые списки',
  appleWebApp: { capable: true, title: 'Списки', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#0b0d12',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ru" className="dark h-full antialiased">
      <body className="h-full bg-bg text-fg">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
