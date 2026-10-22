# دليل النشر الكامل (مجاني بالكامل)

## 1) قاعدة البيانات — Neon (Postgres مجاني)
1. أنشئ حساباً على neon.tech وأنشئ مشروعاً
2. انسخ Connection String وضعه في `DATABASE_URL`
3. محلياً: `npm run db:push` لإنشاء الجداول

## 2) Stripe — الاشتراكات
1. stripe.com → Developers → API keys → انسخ Secret Key
2. Product catalog → أنشئ منتج "Noor HMS Pro" اشتراك شهري → انسخ Price ID في `STRIPE_PRICE_PRO`
3. كرر لمنتج "Noor HMS Clinic" → `STRIPE_PRICE_CLINIC`
4. Webhooks → أضف endpoint: `https://your-domain/api/stripe/webhook`
   - فعّل الأحداث: checkout.session.completed, customer.subscription.deleted, invoice.payment_failed
   - انسخ Signing Secret → `STRIPE_WEBHOOK_SECRET`

## 3) Vercel — النشر
1. ارفع الريبو على GitHub
2. vercel.com → Import Project → اختر الريبو
3. Environment Variables: املأ كل متغيرات `.env.example`
4. Deploy ✅ — كل push على main ينشر تلقائياً

## 4) أول تشغيل
1. افتح الموقع → أنشئ حساب عيادة جديد
2. أضف أطباء ومرضى — البيانات تظهر لحسابك فقط
3. جرّب الترقية من الإعدادات → Checkout
