# دليل النشر الكامل (مجاني بالكامل)

## 1) قاعدة البيانات — Supabase (Postgres مجاني)
1. أنشئ حساباً على supabase.com → New Project (الباقة المجانية: 500MB — تكفي عيادة لسنوات)
2. Project Settings → Database → Connection string → **URI**
   - انسخ رابط الـ **Transaction pooler** (المنفذ 6543) — هو الأنسب لسيرفرات Vercel
3. ضعه في `DATABASE_URL` وأضف: `?sslmode=require&pgbouncer=true&connection_limit=1`
   - مثال: `postgresql://postgres.abcxyz:PASS@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true&connection_limit=1`
4. محلياً: `npm run db:migrate` لإنشاء الجداول من `prisma/migrations` (استخدم رابط Session pooler المنفذ 5432 لأوامر البناء المحلية)
5. ملاحظة: لا تفعّل ميزات Supabase الأخرى (Auth/Storage) — النظام يستخدم Prisma مباشرة على Postgres، Supabase هنا مستضيف قاعدة بيانات فقط

### ترقية نسخة قديمة كانت بتستخدم `prisma db push`
النسخ اللي قبل الميجريشن بتديها الجداول موجودة بالفعل لكن من غير سجل ميجريشن، فلازم
تعمل **baseline** مرة واحدة قبل النشر:

```bash
# 1) علّم ميجريشن الأساس كأنه مطبّق بالفعل (الجداول موجودة)
npx prisma migrate resolve --applied 00000000000000_init

# 2) طبّق ميجريشن التقوية (أعمدة الجلسة/التأكيد/الحذف الناعم، سجل التدقيق، عدّاد الفواتير)
npm run db:migrate
```

ميجريشن التقوية بيبني عدّاد فواتير لكل عيادة من أرقام الفواتير الموجودة، فالترقيم
بيكمل من بعد آخر رقم بدل ما يبدأ من الصفر.

## 2) واتساب التنبيهات (اختياري للتجربة — مطلوب للإرسال الفعلي)
النظام يعمل في **وضع تجريبي** بدون أي إعداد: الرسائل تُسجل في صندوق الصادر وتظهر أكواد الاقتران في لوحة الأدمن.

للإرسال الفعلي، اربط أي بوابة واتساب (Meta Cloud API أو ultramsg أو بوتك الخاص) عبر:
- `WA_GATEWAY_URL` — endpoint يستقبل POST `{ to, message }`
- `WA_GATEWAY_TOKEN` — توكن يُرسل كـ Bearer (اختياري)

بعد النشر: الإعدادات → واتساب التنبيهات → أدخل رقم العيادة → كود الاقتران → متصل ✅

## 2.5) متغيرات إلزامية واختيارية
- `AUTH_SECRET` **إلزامي** (٣٢ حرف على الأقل). السيرفر مش بيقوم من غيره، وبيرفض أي
  قيمة أقصر. لو غيّرته، كل الجلسات القديمة بتخرج ويلزم تسجيل دخول تاني — وده مطلوب
  كمان لو حسّيت إن السر القديم اتسرّب.
- `EMAIL_WEBHOOK_URL` اختياري: من غيره روابط تأكيد البريد بتتكتب في لوج السيرفر
  (وضع تجريبي)، والنظام شغال لكن مفيش رسالة بتوصل للمريض فعليًا.
- حدود الدخول (`AUTH_RATE_LIMIT_*` / `AUTH_IP_RATE_LIMIT_MAX`) اختيارية وبالافتراضي
  ٥ محاولات للحساب و٢٥ للـ IP كل ١٥ دقيقة.

## 3) Vercel — النشر
1. ارفع الريبو على GitHub
2. vercel.com → Import Project → اختر الريبو
3. Environment Variables: املأ كل متغيرات `.env.example` (`AUTH_SECRET` إلزامي)
4. Deploy ✅ — كل push على main ينشر تلقائياً

## 4) النسخ الاحتياطي
خطة النسخ والاسترجاع (قاعدة البيانات + المرفقات) في `docs/BACKUP.md` — اعملها قبل
أول يوم عمل حقيقي على النظام.

## 5) أول تشغيل
1. افتح الموقع → فعّل النظام بحساب المالك (تسجيل واحد فقط — يقفل بعده)
2. من الإعدادات: بيانات العيادة، فريق العمل، ورقم الواتساب
3. أضف أطباء ومرضى وابدأ الشغل — النسخة دي مستقلة وملكك بالكامل

## 6) ترقية قاعدة بيانات موجودة إلى نظام الجدولة (المرحلة ٢)

المرحلة دي بتحوّل وقت الموعد إلى `timestamptz`، وتضيف جداول مواعيد العمل والإجازات
والخدمات، وتضيف قيد قاعدة بيانات يمنع حجز نفس الوقت لنفس الطبيب. نفّذ الخطوات
بالترتيب ده بالحرف:

```bash
# 1) نسخة احتياطية أولاً (إلزامي)
pg_dump "$DATABASE_URL" > backup-before-scheduling.sql

# 2) لو النسخة القديمة كانت شغالة بـ prisma db push ومفيش سجل ميجريشن:
npx prisma migrate resolve --applied 00000000000000_init

# 3) طبّق ميجريشنات التقوية (المرحلة ٠+١) لو لسه مطبقتش
npm run db:migrate
```

**قبل** تطبيق ميجريشنات المرحلة ٢، اتأكد إن مفيش مواعيد قديمة متعارضة — القيد الجديد
هيرفض يتركب على بيانات متعارضة، والميجريشن هيقف برسالة بتقول عدد التعارضات:

```sql
SELECT a.id AS appointment_a, b.id AS appointment_b, a."doctorId",
       a.date AS a_start, a."endsAt" AS a_end, b.date AS b_start, b."endsAt" AS b_end
  FROM "Appointment" a
  JOIN "Appointment" b
    ON a."doctorId" = b."doctorId" AND a.id < b.id
 WHERE a.status <> 'CANCELLED' AND b.status <> 'CANCELLED'
   AND a."deletedAt" IS NULL AND b."deletedAt" IS NULL
   AND a."isWalkIn" = false AND b."isWalkIn" = false
   AND tstzrange(a.date, a."endsAt", '[)') && tstzrange(b.date, b."endsAt", '[)');
```

لو رجعت أي صف: ألغِ أو حرّك موعد واحد من كل زوج (من الواجهة أو بـ SQL)، وبعدها كمّل.

```bash
# 4) طبّق ميجريشنات المرحلة ٢ (بالترتيب)
npm run db:migrate
#   20261207230000_stage_2_scheduling
#   20261207230001_appointment_no_overlap

# 5) تحقق
psql "$DATABASE_URL" -c "SELECT conname FROM pg_constraint WHERE conname = 'Appointment_no_overlap';"
psql "$DATABASE_URL" -c "SELECT extname FROM pg_extension WHERE extname = 'btree_gist';"
```

ملاحظات مهمة على الترقية:

- **امتداد `btree_gist`**: الميجريشن بينشئه تلقائياً (`CREATE EXTENSION IF NOT EXISTS`).
  لو مستخدم قاعدة البيانات مش superuser (زي بعض خطط Supabase) نفّذها مرة واحدة بحساب
  أعلى صلاحية قبل الخطوة ٤: `CREATE EXTENSION IF NOT EXISTS btree_gist;`
- **وقت المواعيد القديمة**: المواعيد كانت متخزنة كـ `timestamp` والقيم فيها UTC (لأن
  Prisma بيكتب UTC دائماً)، فالميجريشن بيقراها كـ UTC — نفس اللحظة بالظبط، مفيش إزاحة.
- **`endsAt` للبيانات القديمة**: اتحسب من مدة الكشف الافتراضية للطبيب (٢٠ دقيقة لو مش
  محددة). راجع المواعيد القديمة لو كانت مدتها مختلفة.
- **بعد الترقية لازم تضبط مواعيد العمل**: من الإعدادات → «مواعيد العيادة» (فترات كل يوم
  + المنطقة الزمنية). من غير الخطوة دي مفيش أي ميعاد هيظهر للحجز، وأي محاولة حجز هترجع
  ٤٠٩ برسالة «مواعيد العمل لسه متظبطتش». الأطباء اللي ليهم مواعيد مختلفة: الأطباء →
  «مواعيد العمل»، وأيام الإجازة من نفس الشاشة.
