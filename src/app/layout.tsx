import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '@/components/ui/Toast';

export const metadata: Metadata = {
  title: 'Noor HMS — نظام إدارة العيادات',
  description: 'نظام متكامل لكل عيادة: ملف طبي شامل، حجز أونلاين، طابور حي، شات دكتور↔مريض، وتنبيهات واتساب تلقائية.',
  icons: { icon: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="%234f46e5"/><text x="32" y="44" font-size="36" font-weight="bold" text-anchor="middle" fill="white" font-family="Arial">N</text></svg>') },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet" />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
