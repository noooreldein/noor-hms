'use client';
import Link from 'next/link';
import { Ico } from '@/components/ui/Icon';
import { useEffect, useState } from 'react';
import { Ident } from '@/components/ui/Ident';
import { Reveal } from '@/components/ui/Reveal';

const FEATURES = [
  { icon: 'folder' as const, t: 'ملف طبي شامل', d: 'زيارات، روشتات، تحاليل وأشعة مرفقة، وملاحظات — كل حاجة عن المريض في مكان واحد.' },
  { icon: 'clock' as const, t: 'طابور حي', d: 'المريض يشوف رقمه وكم واحد قدامه، بيتحدث تلقائياً مع كل حالة.' },
  { icon: 'chat' as const, t: 'شات دكتور ↔ مريض', d: 'محادثات مباشرة، رسائل مقروءة، وردود فورية من فريق العيادة.' },
  { icon: 'bell' as const, t: 'واتساب تلقائي', d: 'تأكيد الحجز، تنبيهات الطابور، ورابط تقييم بعد الزيارة — كله اتوماتيك.' },
  { icon: 'rx' as const, t: 'روشتات إلكترونية', d: 'أدوية وجرعات مرتبطة بملف المريض وسجل الزيارة، مع صيدلية ومخزون.' },
  { icon: 'reports' as const, t: 'تقارير وتحليلات', d: 'إيرادات ومواعيد وتقييمات الأطباء — أرقام عيادتك واضحة قدامك.' },
];

export default function LandingPage() {
  const [clinic, setClinic] = useState<any>(null);
  useEffect(() => { fetch('/api/public/clinic').then(r => r.json()).then(setClinic).catch(() => {}); }, []);
  const name = clinic?.name || 'عيادة الحياة الطبية';

  return (
    <main className="min-h-screen bg-canvas">
      {/* Nav */}
      <nav className="sticky top-0 z-10 border-b border-line/70 bg-surface/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-600 text-xl font-extrabold text-primary-ink">M</div>
            <div>
              <div className="text-base font-bold">{name}</div>
              <div className="text-[11px] text-soft">{clinic?.specialty || 'نظام إدارة عيادات متكامل'}</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/patient/doctors" className="btn-outline hidden sm:inline-flex">احجز موعد</Link>
            <Link href="/login" className="btn-outline">دخول الإدارة</Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <Reveal index={0} count={5}>
      <section className="relative overflow-hidden bg-gradient-to-b from-primary-50/80 via-line to-canvas">
        <div className="mx-auto max-w-6xl px-6 pb-20 pt-16 text-center">
          <div className="mx-auto mb-5 inline-block rounded-full border border-primary-200 bg-surface px-4 py-1.5 text-xs font-bold text-primary-700 shadow-sm">
            {clinic?.specialty || 'عيادة متكاملة'} {clinic?.address ? `· ${clinic.address}` : '· حجز أونلاين وطابور حي'}
          </div>
          <h1 className="mx-auto max-w-3xl text-4xl font-extrabold leading-tight text-ink md:text-5xl">
            رعاية طبية من أول الحجز لحد الروشتة
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-8 text-soft">
            احجز موعدك أونلاين في دقيقة، تابع دورك في الطابور لايف، واستلم روشتاتك وتحاليلك في ملفك الطبي — وتكلم مع دكتورك في أي وقت.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/patient/doctors" className="btn-primary px-8 py-3.5 text-base !bg-ok hover:!bg-ok">احجز موعدك الآن</Link>
            <Link href="/patient/register" className="btn-outline px-8 py-3.5 text-base">إنشاء حساب مريض</Link>
          </div>
          <div className="mx-auto mt-10 flex max-w-2xl flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs text-soft">
            <span className="flex items-center gap-1.5">✓ تأكيد حجز فوري</span>
            <span className="flex items-center gap-1.5">✓ تنبيه واتساب قبل دورك</span>
            <span className="flex items-center gap-1.5">✓ تقييمات من مرضى فعليين</span>
            <span className="flex items-center gap-1.5">✓ ملف طبي محفوظ لك</span>
          </div>
        </div>
      </section>

            </Reveal>

{/* Features */}
      <Reveal index={1} count={5}>
      <section className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-center text-2xl font-extrabold">نظام واحد يشيل العيادة كلها</h2>
        <p className="mt-2 text-center text-sm text-soft">كل ما تحتاجه العيادة — وكل ما يحتاجه مريضك</p>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(f => (
            <div key={f.t} className="card p-6 transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50 text-primary-700"><Ico name={f.icon} className="h-5 w-5" /></div>
              <h3 className="mt-3.5 text-base font-bold">{f.t}</h3>
              <p className="mt-1.5 text-sm leading-6 text-soft">{f.d}</p>
            </div>
          ))}
        </div>
      </section>

            </Reveal>

{/* How it works */}
      <Reveal index={2} count={5}>
      <section className="bg-surface py-16">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-center text-2xl font-extrabold">رحلة المريض في 4 خطوات</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-4">
            {[
              ['1', 'ابحث واختار', 'اختار الدكتور المناسب بالتخصص والتقييمات وسعر الكشف.'],
              ['2', 'احجز أونلاين', 'اختار المعاد المناسب — التأكيد بيوصلك واتساب فوراً.'],
              ['3', 'تابع دورك', 'شاشة الطابور الحي بتوريك رقمك وكم واحد قدامك.'],
              ['4', 'استلم ملفك', 'الروشتة والتحاليل في حسابك — وتقييمك بيساعد غيرك.'],
            ].map(([n, t, d]) => (
              <div key={n} className="relative text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-600 text-lg font-extrabold text-primary-ink shadow-md">{n}</div>
                <h3 className="mt-4 text-sm font-bold">{t}</h3>
                <p className="mt-1.5 text-xs leading-5 text-soft">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

            </Reveal>

{/* Two audiences */}
      <Reveal index={3} count={5}>
      <section className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="card border-2 border-primary-100 p-8">
            <h3 className="text-lg font-bold text-primary-700">للعيادة والإدارة</h3>
            <p className="mt-2 text-sm leading-7 text-soft">
              مرضى ومواعيد وروشتات وصيدلية وفواتير وتقارير، ملف طبي شامل لكل مريض، وتنبيهات واتساب أوتوماتيك — نسختك الخاصة، بياناتك ملكك وحدك.
            </p>
            <Link href="/login" className="btn-primary mt-6">دخول النظام</Link>
          </div>
          <div className="card border-2 border-ok p-8">
            <h3 className="text-lg font-bold text-ok-ink">للمرضى</h3>
            <p className="mt-2 text-sm leading-7 text-soft">
              حسابك الشخصي: مواعيدك، روشتاتك، تحاليلك وأشعتك، فواتيرك، وشات مباشر مع دكتورك — كله مجاني.
            </p>
            <div className="mt-6 flex gap-2">
              <Link href="/patient/doctors" className="btn-primary !bg-ok hover:!bg-ok">احجز دكتور</Link>
              <Link href="/patient/login" className="btn-outline">دخول المريض</Link>
            </div>
          </div>
        </div>
      </section>

            </Reveal>

{/* Footer */}
      <Reveal index={4} count={5}>
      <footer className="border-t border-line bg-surface py-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-600 font-extrabold text-primary-ink">M</div>
            <div>
              <div className="text-sm font-bold">{name}</div>
              <div className="text-[10px] text-soft">مدار HMS — نظام إدارة العيادات</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-5 text-xs text-soft">
            <Link href="/patient/doctors" className="hover:text-primary-600">احجز موعد</Link>
            <Link href="/patient/login" className="hover:text-primary-600">بوابة المريض</Link>
            <Link href="/login" className="hover:text-primary-600">دخول الإدارة</Link>
            {clinic?.phone && <Ident className="font-mono">{clinic.phone}</Ident>}
          </div>
        </div>
      </footer>
      </Reveal>
    </main>
  );
}
