# التقوية (stage 8)

## الفحوصات اللي بتشتغل لوحدها
- **CI** (`.github/workflows/ci.yml`): على كل push وكل pull request بيقوم قاعدة
  Postgres 16 فاضية، يشغّل `prisma migrate deploy` عليها، وبعدها
  `tsc --noEmit`، ثم `vitest run` (اختبارات المنطق + اختبارات قاعدة البيانات)،
  ثم `next build`. يعني أي migration مش بتشتغل على قاعدة فاضية بتفشل قبل الدمج.
- **اختبارات الوحدة**: 196 اختبار في 26 ملف (`npx vitest run`)، منها اختبارات
  الترقيم (pagination) وحسابات الفلوس والمخزون.
- **الهارنس** (`node scripts/harness.mjs`): 88 فحص على HTTP بقاعدة حقيقية،
  ويغطي الفلوس، الصيدلية، الواتساب، الترقيم، **وعزل العيادات**.

## عزل العيادات: إيه اللي بيتأكد فعلاً
الهارنس بيعمل عيادة تانية بمالكها، ويسجّل دخول بيها، وبعدين يحاول ياخد بيانات
العيادة الأولى: قراءة مريض، تعديله، حذفه، قراءة فاتورة، تحصيل دفعة عليها،
تنزيل الـPDF، قراءة صرف، صرف لمريض مش بتاعه، كتابة روشتة، قراءة الزيارات
والعلامات الحيوية وحركة المخزون. كل المحاولات بترجع 404 (أو 400 للروشتة لأن
المريض مش موجود أصلاً)، وكل قوايم العيادة التانية فاضية، وتقاريرها أصفار،
وبيانات العيادة الأولى زي ما هي بعد المحاولات.

## الترقيم (pagination)
كل قايمة بترجّع نفس الشكل: `{ items, total, page, pageSize, hasMore }`،
وبتاخد `?page=` و`?pageSize=` (الافتراضي 50، الأقصى 200 حتى لو طلبت أكتر).
زيارات المريض والعلامات الحيوية بترجّع نفس المفاتيح القديمة (`visits`,
`readings`) مع `total` و`hasMore` جنبها.

## الهيدرز (في `next.config.mjs`)
`X-Frame-Options: DENY`، `Content-Security-Policy` (كل حاجة من نفس الأصل،
`frame-ancestors 'none'`، `object-src 'none'`)، `X-Content-Type-Options: nosniff`،
`Referrer-Policy: strict-origin-when-cross-origin`، `Permissions-Policy` مقفولة
على الكاميرا والمايك والموقع والدفع، `Cross-Origin-Opener-Policy: same-origin`،
`Cross-Origin-Resource-Policy: same-origin`، `X-Permitted-Cross-Domain-Policies: none`،
`Strict-Transport-Security` في الإنتاج، و`Cache-Control: no-store` على كل `/api/*`
عشان بيانات المرضى والفواتير ما تتخزنش في cache. و`x-powered-by` مقفول.

## الصحة والأخطاء
- `GET /api/health` بيرجّع 200 لو الداتابيز ردّت، و503 لو لأ، مع مزوّدي الواتساب المتاحين،
  وهل مهمة التذكير مفعّلة، وهل فيه مستقبل للأخطاء. مفيهوش أي بيانات مرضى ولا مفاتيح.
  المسار ده **ديناميك** (مش بيتولد وقت البناء) عشان ما يجاوبش بـ«تمام» من لحظة البناء
  وداتابيز العيادة واقعة.
- `src/lib/monitoring.ts`: كل خطأ سيرفر بيتكتب سطر JSON على stderr، ولو
  `MONITORING_WEBHOOK_URL` متظبط بيتبعت نفس السطر هناك (Sentry relay أو أي
  collector)، fire-and-forget عشان المراقبة ما تعطّلش الرد. اللي بيتبعت:
  الوقت، الرسالة، الـstack، المسار، الحالة، وIDs العيادة والمستخدم — مش أسماء
  مرضى ولا هواتف ولا محتوى.

## متغيرات بيئة اختيارية جديدة
- `MONITORING_WEBHOOK_URL`: مكان استقبال الأخطاء. من غيره الأخطاء بتفضل في اللوج.
- `MONITORING_WEBHOOK_TOKEN`: لو المستقبل محتاج Bearer token.
