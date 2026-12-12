/**
 * The renewal warning inside the clinic's own copy.
 *
 * Server-rendered on purpose: the licence only exists in the signed header the
 * gate sends, so the browser never has to be trusted with it. When there is no
 * licence (dev, tests, a copy run without the gate) nothing is shown.
 */
import { readLicense } from '@/lib/license';
import { renewalWarning, renewLink, SUPPORT_WHATSAPP } from '@/lib/expiry-warning';

export function LicenseBanner() {
  const lic = readLicense();
  const warn = renewalWarning(lic);
  if (!warn) return null;

  const urgent = warn.tone === 'urgent';
  const box = urgent
    ? 'bg-red-50 border-red-200 text-red-900'
    : 'bg-amber-50 border-amber-200 text-amber-900';
  const cta = urgent ? 'bg-red-700 text-white' : 'bg-amber-700 text-white';

  return (
    <div
      className={`mb-4 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-2.5 text-[12.5px] ${box}`}
      role="status"
    >
      <span className="flex-1">
        <b>{warn.text.split(' كود الترخيص: ')[0]}</b>
        {' '}
        <span className="opacity-85">
          كود الترخيص:{' '}
          <span dir="ltr" style={{ unicodeBidi: 'isolate', whiteSpace: 'nowrap' }}>{warn.code}</span>
        </span>
      </span>
      <a
        className={`whitespace-nowrap rounded-md px-3 py-1.5 text-[12.5px] font-semibold ${cta}`}
        href={renewLink(lic)}
        target="_blank"
        rel="noreferrer"
      >
        جدّد الاشتراك
      </a>
      <a
        className="whitespace-nowrap rounded-md border border-current px-3 py-1.5 text-[12.5px] font-semibold"
        href={`https://wa.me/${SUPPORT_WHATSAPP}`}
        target="_blank"
        rel="noreferrer"
      >
        كلّم الدعم
      </a>
    </div>
  );
}
