# دليل النشر الكامل (مجاني بالكامل)

## 1) قاعدة البيانات — Supabase (Postgres مجاني)
1. أنشئ حساباً على supabase.com → New Project (الباقة المجانية: 500MB — تكفي عيادة لسنوات)
2. Project Settings → Database → Connection string → **URI**
   - انسخ رابط الـ **Transaction pooler** (المنفذ 6543) — هو الأنسب لسيرفرات Vercel
3. ضعه في `DATABASE_URL` وأضف: `?sslmode=require&pgbouncer=true&connection_limit=1`
   - مثال: `postgresql://postgres.abcxyz:PASS@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true&connection_limit=1`
4. محلياً: `npm run db:push` لإنشاء الجداول (استخدم رابط Session pooler المنفذ 5432 لأوامر البناء المحلية)
5. ملاحظة: لا تفعّل ميزات Supabase الأخرى (Auth/Storage) — النظام يستخدم Prisma مباشرة على Postgres، Supabase هنا مستضيف قاعدة بيانات فقط

## 2) واتساب التنبيهات (اختياري للتجربة — مطلوب للإرسال الفعلي)
النظام يعمل في **وضع تجريبي** بدون أي إعداد: الرسائل تُسجل في صندوق الصادر وتظهر أكواد الاقتران في لوحة الأدمن.

للإرسال الفعلي، اربط أي بوابة واتساب (Meta Cloud API أو ultramsg أو بوتك الخاص) عبر:
- `WA_GATEWAY_URL` — endpoint يستقبل POST `{ to, message }`
- `WA_GATEWAY_TOKEN` — توكن يُرسل كـ Bearer (اختياري)

بعد النشر: الإعدادات → واتساب التنبيهات → أدخل رقم العيادة → كود الاقتران → متصل ✅

## 3) Vercel — النشر
1. ارفع الريبو على GitHub
2. vercel.com → Import Project → اختر الريبو
3. Environment Variables: املأ كل متغيرات `.env.example`
4. Deploy ✅ — كل push على main ينشر تلقائياً

## 4) أول تشغيل
1. افتح الموقع → فعّل النظام بحساب المالك (تسجيل واحد فقط — يقفل بعده)
2. من الإعدادات: بيانات العيادة، فريق العمل، ورقم الواتساب
3. أضف أطباء ومرضى وابدأ الشغل — النسخة دي مستقلة وملكك بالكامل
