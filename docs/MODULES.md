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
| /api/medicines | GET/POST/PATCH/DELETE | صيدلية |
| /api/invoices | GET/POST | فواتير بترقيم تسلسلي لكل عيادة |
| /api/reports | GET | تحليلات ٦ أشهر |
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
