import { describe, it, expect } from 'vitest';
import { renewalWarning, renewLink, RENEW_WARN_DAYS } from '../expiry-warning';
import type { MadarLicense } from '../license-edge';

function licence(days: number, overrides: Partial<MadarLicense> = {}): MadarLicense {
  return {
    product: 'madar-hms',
    license_id: 'lic_TEST',
    code: 'MH-1111-2222-3333',
    plan: { id: 'hms-clinic', name_ar: 'عيادة', name_en: 'Clinic', limits: { seats: 3, branches: 1, projects: null }, features: [] },
    customer: { name: 'عيادة الاختبار', company: null },
    starts_on: '2026-12-01',
    expires_on: '2026-12-16',
    days_remaining: days,
    install_id: 'test.local',
    ...overrides,
  } as MadarLicense;
}

describe('renewal warning', () => {
  it('says nothing while the subscription is comfortable', () => {
    expect(renewalWarning(licence(RENEW_WARN_DAYS + 1))).toBeNull();
    expect(renewalWarning(null)).toBeNull();
  });

  it('warns a week out, in the calm tone, with the end date', () => {
    const w = renewalWarning(licence(5))!;
    expect(w.tone).toBe('soon');
    expect(w.text).toContain('باقي 5 أيام');
    expect(w.text).toContain('16/12/2026');
    expect(w.text).toContain('MH-1111-2222-3333');
  });

  it('raises its voice tomorrow', () => {
    const w = renewalWarning(licence(2))!;
    expect(w.tone).toBe('urgent');
    expect(w.text).toContain('باقي يوم واحد');
  });

  it('on the last day it says the copy will stop, not that it has', () => {
    const w = renewalWarning(licence(1))!;
    expect(w.tone).toBe('urgent');
    expect(w.text).toContain('اليوم آخر يوم');
    expect(w.text).toContain('تتوقف النسخة حتى يتجدد');
  });

  it('the renewal message carries the code, plan and end date', () => {
    const link = decodeURIComponent(renewLink(licence(5)));
    expect(link.startsWith('https://wa.me/')).toBe(true);
    expect(link).toContain('MH-1111-2222-3333');
    expect(link).toContain('عيادة');
    expect(link).toContain('2026-12-16');
  });
});
