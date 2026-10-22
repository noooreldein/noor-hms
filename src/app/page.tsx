import Link from 'next/link';
import { PLANS } from '@/lib/plans';

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-slate-50">
      {/* Nav */}
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-xl font-extrabold text-white">N</div>
          <div>
            <div className="text-base font-bold">Noor HMS</div>
            <div className="text-[11px] text-slate-500">نظام إدارة العيادات</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/patient/doctors" className="btn-outline hidden sm:inline-flex">للمرضى — ابحث عن طبيب</Link>
          <Link href="/login" className="btn-outline">دخول العيادات</Link>
          <Link href="/register" className="btn-primary">ابدأ ١٤ يوم مجاناً</Link>
        </div>
      </nav>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pb-16 pt-10 text-center">
        <div className="mx-auto mb-4 inline-block rounded-full bg-brand-50 px-4 py-1.5 text-xs font-bold text-brand-700">
          منصة SaaS — كل عيادة ببياناتها المعزولة
        </div>
        <h1 className="mx-auto max-w-3xl text-4xl font-extrabold leading-tight md:text-5xl">
          أدر عيادتك بالكامل من مكان واحد
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base text-slate-600">
          سجلات مرضى ذكية، مواعيد بلا تعارض، روشتات إلكترونية، صيدلية وفواتير وتقارير — نظام واحد يستخدمه كل عضو في فريقك، وكل بيانات عيادتك محفوظة ومعزولة لك وحدك.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/register" className="btn-primary px-6 py-3 text-base">ابدأ التجربة المجانية</Link>
          <Link href="/patient/doctors" className="btn-outline px-6 py-3 text-base !border-emerald-600 !text-emerald-700 hover:!bg-emerald-600 hover:!text-white">أنا مريض — احجز دكتور ⌕</Link>
        </div>
        <p className="mt-4 text-xs text-slate-500">منصة من الجانبين: العيادات تدير شغلها، والمرضى يحجزون ويتابعون ويكلموا دكتورهم.</p>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-6 pb-16">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['病历ات المرضى', 'ملف طبي كامل لكل مريض: بيانات، تاريخ مرضي، حساسية، وروشتاته السابقة.'],
            ['المواعيد', 'جدولة مواعيد لكل طبيب مع حالات (محجوز/تم/ملغي/لم يحضر) وبحث سريع.'],
            ['الروشتات الإلكترونية', 'اكتب الروشتة مع الأدوية والجرعات، وترتبط بملف المريض والطبيب.'],
            ['الصيدلية', 'مخزون أدوية مع تنبيه تلقائي عند الاقتراب من حد الطلب.'],
            ['الفواتير والإيرادات', 'فواتير مرتبطة بالمرضى وحالة الدفع، وتقارير إيرادات شهرية.'],
            ['عزل بيانات كامل', 'كل عيادة تشوف بياناتها فقط — عزل على مستوى كل استعلام (multi-tenant).'],
          ].map(([t, d]) => (
            <div key={t} className="card p-6">
              <h3 className="text-base font-bold">{t}</h3>
              <p className="mt-1.5 text-sm leading-6 text-slate-600">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Two-sided marketplace */}
      <section className="mx-auto max-w-6xl px-6 pb-16">
        <h2 className="mb-8 text-center text-2xl font-extrabold">منصة واحدة، عالجان</h2>
        <div className="grid gap-5 md:grid-cols-2">
          <div className="card border-2 border-brand-100 p-7">
            <h3 className="text-lg font-bold text-brand-700">للعيادات والمراكز الطبية</h3>
            <p className="mt-1 text-sm text-slate-600">سجّل عيادتك وضمّ فريقك: مرضى ومواعيد وروشتات وصيدلية وفواتير وتقارير — ببيانات معزولة بالكامل وباقات اشتراك مرنة.</p>
            <Link href="/register" className="btn-primary mt-5">سجّل عيادتك</Link>
          </div>
          <div className="card border-2 border-emerald-100 p-7">
            <h3 className="text-lg font-bold text-emerald-700">للمرضى</h3>
            <p className="mt-1 text-sm text-slate-600">ابحث عن طبيب بالتخصص والتقييمات، احجز أونلاين، شوف روشتاتك وفواتيرك، وتكلم مع دكتورك في شات مباشر — مجاناً.</p>
            <Link href="/patient/doctors" className="btn-outline mt-5 !border-emerald-600 !text-emerald-700 hover:!bg-emerald-600 hover:!text-white">ابحث عن طبيب</Link>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="mx-auto max-w-6xl px-6 pb-20">
        <h2 className="mb-2 text-center text-2xl font-extrabold">باقات بسيطة وواضحة</h2>
        <p className="mb-8 text-center text-sm text-slate-600">ابدأ مجاناً ١٤ يوم — بدون بطاقة بنكية. طوّر وقتما تريد.</p>
        <div className="grid gap-5 md:grid-cols-3">
          {PLANS.map(p => (
            <div key={p.key} className={`card relative p-6 ${p.key === 'PRO' ? 'border-brand-600 ring-2 ring-brand-100' : ''}`}>
              {p.key === 'PRO' && (
                <span className="absolute -top-3 start-6 rounded-full bg-brand-600 px-3 py-1 text-[11px] font-bold text-white">الأكثر شعبية</span>
              )}
              <h3 className="text-lg font-bold">{p.name}</h3>
              <div className="mt-1 text-2xl font-extrabold text-brand-700">{p.price}</div>
              <p className="mt-1 text-xs text-slate-500">{p.tagline}</p>
              <ul className="mt-4 flex flex-col gap-2 text-sm">
                {p.features.map(f => <li key={f} className="flex items-center gap-2"><span className="text-emerald-600">✓</span>{f}</li>)}
              </ul>
              <Link href="/register" className={`mt-6 w-full ${p.key === 'PRO' ? 'btn-primary' : 'btn-outline'}`}>ابدأ الآن</Link>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-slate-200 py-8 text-center text-xs text-slate-500">
        Noor HMS — نظام إدارة عيادات SaaS · مبني بـ Next.js + TypeScript + PostgreSQL
      </footer>
    </main>
  );
}
