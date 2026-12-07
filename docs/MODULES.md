# خريطة الـ API

| المسار | الطرق | الوظيفة |
|---|---|---|
| /api/auth/register | POST | إنشاء عيادة + مالك (transaction) |
| /api/auth/login | POST | دخول وإصدار JWT cookie |
| /api/auth/logout | POST | إنهاء الجلسة |
| /api/dashboard | GET | KPIs ونظرة عامة للعيادة |
| /api/patients | GET/POST | قائمة بحث + إضافة (مع حد الباقة) |
| /api/patients/[id] | PATCH/DELETE | تعديل/حذف مع إثبات الملكية |
| /api/doctors | GET/POST | أطباء (حد الباقة مطبق) |
| /api/appointments | GET/POST | مواعيد بفلاتر |
| /api/prescriptions | GET/POST | روشتات إلكترونية |
| /api/medicines | GET/POST/PATCH/DELETE | صيدلية (المخزون مش قابل للتعديل من هنا) |
| /api/medicines/[id]/stock | POST | استلام/تسوية/تلف — كل حركة بتتسجل |
| /api/medicines/[id]/movements | GET | سجل حركة المخزون برصيد بعد كل حركة |
| /api/dispenses | GET/POST | صرف دواء لمريض (بيخصم المخزون في نفس الـ transaction) |
| /api/dispenses/[id] | GET | تفاصيل صرف + الحركات اللي سببها |
| /api/dispenses/[id]/void | POST | إلغاء صرف ومرتجع للمخزون |
| /api/invoices | GET/POST | فواتير بترقيم تسلسلي لكل عيادة |
| /api/invoices/[id]/payments | GET/POST | دفعات الفاتورة (جزئية، كاش بالباقي) |
| /api/invoices/[id]/pdf | GET | فاتورة PDF |
| /api/payments | GET | سجل الدفعات |
| /api/payments/[id] | DELETE | إلغاء دفعة |
| /api/payments/[id]/receipt | GET | إيصال PDF |
| /api/reports | GET | تحليلات ٦ أشهر |
| /api/reports/daily | GET | تقفيل اليوم |
| /api/reports/doctors | GET | تحصيل كل طبيب |
| /api/whatsapp/webhook | GET/POST | تحقق Meta + استقبال رسائل المرضى وتوجيهها |
| /api/cron/reminders | GET/POST | وظيفة تذكير المواعيد (24 ساعة) — محتاجة CRON_SECRET |
| /api/settings | GET/PATCH | بيانات العيادة + الفريق |
| /api/team | POST/DELETE | أعضاء بصلاحيات (OWNER فقط) |
| /api/billing | GET | حالة الاشتراك والاستخدام |
| /api/stripe/checkout | POST | إنشاء جلسة دفع |
| /api/stripe/webhook | POST | تفعيل/إلغاء الباقات |

كل مسار (عدا auth) يبدأ بـ `requireSession()` — لا استعلام خارج نطاق العيادة.


## v1.1.0 — Patient platform
المريض كيان مستقل (`PatientUser`) لا يتبع عيادة — ينضم لملف المريض داخل العيادة عند أول حجز.
الشات: `ChatThread` (عيادة + طبيب + مريض) و`ChatMessage` مع علامة قراءة؛ اللايف عبر polling لأن النشر serverless (Vercel).
التقييمات: `Review` بـ unique(mرضى/طبيب) — الإنشاء متطلب فيه موعد COMPLETED مثبت.

## v2.0 — Money in piastres
كل المبالغ أعداد صحيحة بالقروش (`*Minor`). الفاتورة رأس (خصم/ضريبة/إجمالي/مدفوع) + بنود
(`InvoiceLine`)، والدفعة سطر مستقل (`Payment`) بإيصال مرقّم. حالة الفاتورة مش بتتكتب بالإيد:
بتتحسب من مجموع الدفعات (`UNPAID` → `PARTIAL` → `PAID`)، والمبالغ مش قابلة للتعديل بعد أول دفعة —
التصحيح بيتعمل بإلغاء الدفعة. التقارير كلها من الدفعات الحية مش من حالة الفاتورة.
الترقيم (`INV-YYYY-NNNN` و`RCP-YYYY-NNNN`) من عدّاد مقفول داخل نفس الـ transaction، فمفيش تكرار
ولا فجوات تحت الطلبات المتزامنة. بوابات الدفع: واجهة `PaymentProvider` — المتاح دلوقتي
`ManualCashProvider` بس، وأي بوابة حقيقية بتتسجل من غير ما الصفحات تتغير.

## v2.0 — Pharmacy shelf
`Medicine.stock` مش بيتكتب غير من `applyStock` في `src/lib/pharmacy.ts`، وكل تغيير بيسيب
`StockMovement` (السبب، التغيير، الرصيد بعده). الصرف (`Dispense` + `DispenseLine`) بيخصم
كل بند أو مفيش حاجة خالص، وبيرفض أي كمية أكبر من المتاح، وبيربط الروشتة والمريض والطبيب.
إلغاء الصرف بيرجع الكميات بحركة `RETURN`. الصلاحية على الدواء (`expiryDate`) مع تحذير قبل
30 يوم (`EXPIRY_WARN_DAYS`)، والفلترة في شاشة الصيدلية: تحت حد الطلب / قرب الانتهاء / منتهي.

## v2.0 — WhatsApp
الإرسال عبر واجهة واحدة (`src/lib/whatsapp/provider.ts`): `DryRunProvider` (الافتراضي — بيسجل اللي
كان هيتبعت ومش بيبعت حاجة) و`MetaCloudProvider` (Graph API، قوالب لما تكون برة نافذة الـ24 ساعة).
`providerFor()` بيختار Meta بس لما يكون فيه توكن على السيرفر AND العيادة ليها `waPhoneNumberId`،
لأن الـwebhook بيسمّي الرقم مش العيادة — فالرقم هو اللي بيحدد العيادة. كل إرسال بيتسجل في
`WhatsAppLog` بحالة `SENT` / `DRY_RUN` / `FAILED` ومعاه سبب الفشل.

التذكير: `runReminders` بتشتغل على نافذة 24 ساعة (±2 ساعة تأخير مسموح)، وبتختم `reminderSentAt`
على الموعد، فتشتغل كام مرة ما تحب من غير تكرار. الرسائل الواردة بتتخزن في `WhatsAppInbound`
بمفتاح `providerMessageId` (فإعادة المحاولة من Meta مش بتسجل مرتين) وبتتوجّه للمريض صاحب الرقم.

متغيرات البيئة: `WA_META_TOKEN` (توكن نظام دائم)، `WA_META_APP_SECRET` (توقيع الـwebhook)،
`WA_META_VERIFY_TOKEN` (تحقق الاشتراك)، `WA_META_GRAPH_VERSION` (افتراضي v21.0)، `CRON_SECRET`.
رقم كل عيادة بيتخزن في `Clinic.waPhoneNumberId` من شاشة الإعدادات، مش في متغير بيئة.
