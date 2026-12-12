import { LicenseBanner } from '@/components/dashboard/LicenseBanner';

/**
 * The sign-in screen is the first thing a clinic sees in the morning, so the
 * renewal warning belongs here too — not only inside the dashboard. It reads as
 * a notice bar above the page, not as part of the form.
 */
export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-2">
          <LicenseBanner />
        </div>
      </div>
      {children}
    </>
  );
}
