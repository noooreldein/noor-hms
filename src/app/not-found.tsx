import Link from 'next/link';

/**
 * The page a mistyped link lands on.
 *
 * Next's default answers in English — «This page could not be found.» — which a lab's patient or a
 * receptionist reads as a broken product rather than a wrong address. This is the same sentence in the
 * product's own register, with a way back instead of a dead end.
 */
export default function NotFound() {
  return (
    <div dir="rtl" className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="text-3xl font-extrabold text-ink">404</div>
      <h1 className="text-lg font-bold text-ink">هذه الصفحة غير موجودة</h1>
      <p className="text-sm text-soft">
        قد يكون الرابط قديماً أو مكتوباً بشكل غير صحيح. يمكنك العودة إلى الصفحة الرئيسية والمتابعة من هناك.
      </p>
      <Link href="/" className="mt-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-ink">
        العودة إلى الصفحة الرئيسية
      </Link>
    </div>
  );
}
