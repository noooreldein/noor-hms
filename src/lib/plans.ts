/** SaaS plan catalog + tier limits (pricing follows the practitioner-seat model). */

export interface PlanDef {
  key: 'FREE' | 'PRO' | 'CLINIC';
  name: string;
  price: string;            // display price
  stripePriceId?: string;  // env-keyed, wired at deploy time
  tagline: string;
  limits: { doctors: number | null; patients: number | null; prescriptions: number | null };
  features: string[];
}

export const PLANS: PlanDef[] = [
  {
    key: 'FREE',
    name: 'التجريبية',
    price: 'مجاني ١٤ يوم',
    tagline: 'جرّب النظام كاملاً بدون بطاقة',
    limits: { doctors: 1, patients: 100, prescriptions: 50 },
    features: ['طبيب واحد', 'حتى ١٠٠ مريض', '٥٠ روشتة', 'مواعيد غير محدودة', 'فواتير أساسية'],
  },
  {
    key: 'PRO',
    name: 'الاحترافية',
    price: '٤٩٩ ج.م / شهرياً',
    tagline: 'لعيادة واحدة growing',
    limits: { doctors: 5, patients: null, prescriptions: null },
    features: ['حتى ٥ أطباء', 'مرضى غير محدودين', 'روشتات غير محدودة', 'صيدلية وفواتير', 'تقارير متقدمة', 'دعم أولوية'],
  },
  {
    key: 'CLINIC',
    name: 'العيادة المتعددة',
    price: '١٢٩٩ ج.م / شهرياً',
    tagline: 'لمركز طبي متعدد التخصصات',
    limits: { doctors: null, patients: null, prescriptions: null },
    features: ['أطباء غير محدودين', 'كل ميزات الاحترافية', 'فريق عمل بصلاحيات', 'تصدير بيانات', 'دعم مخصص'],
  },
];

export function planOf(key: string): PlanDef {
  return PLANS.find(p => p.key === key) ?? PLANS[0];
}

/** Returns true when within plan limits; message explains the upgrade reason. */
export function checkLimit(
  plan: string,
  resource: 'doctors' | 'patients' | 'prescriptions',
  currentCount: number,
): { ok: boolean; message?: string } {
  const limit = planOf(plan).limits[resource];
  if (limit === null) return { ok: true };
  if (currentCount < limit) return { ok: true };
  return { ok: false, message: `وصلت لحد الباقة (${limit}). طوّر باقتك لإضافة المزيد.` };
}
