import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '@/components/ui/Toast';

export const metadata: Metadata = {
  title: 'Noor HMS — نظام إدارة العيادات',
  description: 'منصة SaaS لإدارة العيادات: سجلات مرضى، مواعيد، روشتات إلكترونية، صيدلية وفواتير — لكل عيادة بياناتها المعزولة.',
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
