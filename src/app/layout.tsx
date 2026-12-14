import './fonts.css';
import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '@/components/ui/Toast';
import { DemoChip } from '@/components/ui/DemoChip';

export const metadata: Metadata = {
  title: 'مدار HMS — نظام إدارة العيادات',
  description: 'نظام متكامل لكل عيادة: ملف طبي شامل، حجز أونلاين، طابور حي، شات دكتور↔مريض، وتنبيهات واتساب تلقائية.',
  // the browser chrome takes the accent, so the tab and the phone's status bar
  // are the product's colour rather than a leftover from whatever it was copied from
  themeColor: '#0d5a6b', // tokens-ignore: metadata colour, must equal --primary
  // tokens-ignore: an SVG data URI cannot read CSS variables, so the favicon's
  // fill is the one place a colour is written out; it must match --primary. tokens-ignore
  icons: { icon: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="%230d5a6b"/><text x="32" y="44" font-size="36" font-weight="bold" text-anchor="middle" fill="white" font-family="Arial">N</text></svg>') },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <ToastProvider>{children}</ToastProvider>
        <DemoChip />
      </body>
    </html>
  );
}
