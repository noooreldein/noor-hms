# نسخة المعمل: القرارات التي لا يجوز أن تُتخذ في الكود وحده

## النظام لا يقرر ولا يحسب

**القاعدة، بكلمات صاحب المنتج:** «الغي انه يقرر او يحسب»، ثم «ابعد عن قيم التحاليل،
انت بتبني نظام ادارة معمل وخلاص». النظام يحمل ما أنتجه الجهاز، وما ضبطه المعمل من
مدى مرجعي، ويسجّل من أدخل ومن اعتمد ومتى — ولا يكوّن رأياً في الرقم.

**ما يعنيه ذلك عملياً:**

- لا مقارنة بين قيمة ومدى، ولا علامة محسوبة (طبيعي/مرتفع/منخفض/حرج)، ولا تسمية حالة
  على أي شاشة أو تقرير أو إشعار.
- لا تصنيف حرج تلقائي، ولا سجل تنبيه (`LabAlert`)، ولا شاشة قيم حرجة، ولا تصعيد
  محسوب من وقت التنبيه. **حُذف ذلك من الكود في 17/12**، بعد أن كان مبنياً ومكتوباً
  هنا كتصميم — وهذا هو سبب كتابة هذا القسم في أول الملف: ما يُوثَّق كتصميم يعود بعد
  ستة أشهر.
- لا فحص فرق (delta) بين قيمتين، ولا تقييم Westgard، ولا حكم نجاح/فشل على ضبط الجودة.
  الضبط **سجلات فقط** يملأها المعمل، بلا حكم مرفق.
- لا محرك معادلات ولا قيمة مشتقة تُطبع كنتيجة. لو أراد المعمل eGFR فهو تحليل يُطلب
  من الجهاز مثل غيره.

**ما يبقى، وهو كل علاقة النظام بالقيمة:** اسم التحليل، والرقم كما وصل من الجهاز أو من
الفني، والوحدة، والمدى المرجعي الذي ضبطه المعمل جنباً إلى جنب بلا حكم، وحرف العلامة
الذي أرسله الجهاز نفسه (`instrumentFlag`) كما وصل، ومن أدخله ومن اعتمده ومتى وتحت أي
سياسة، واسم الجهاز إن كان هو من أنتج الرقم.

**ما لا يُبنى الآن:** إن أراد المعمل تنبيهاً على قيمة خطرة، فهذا **قاعدة يضبطها
المعمل** ويستلمها شخص مسمّى — لا النظام يقرر ما هو خطير. لم يُبنَ بعد، ويُقال للعميل
صراحةً أنه غير موجود.

**الحارس:** `src/lib/__tests__/no-computed-verdict.test.ts` يفشل إذا ظهر في نطاق
المعمل أي اسم حكم، أو أي مقارنة بين قيمة ومدى، أو أي مكان في المخطط يخزّن حكماً.
الاختبار يجري في كل تشغيل، فلا تعود القاعدة إلى الوثيقة وحدها.

**السبب الذي ذكره صاحب المنتج:** المسؤولية القانونية. «انت مين عشان تعمل نظام يحسب
بنفسه ويقرر بنفسه؟» — النظام الذي يقرر يأخذ مسؤولية القرار، والقرار للمعمل وحده.

## سياسة الاعتماد (Two-step authorisation)

- المعمل يختار: شخص واحد يعتمد نتيجته (`SELF`)، أو شخص ثانٍ مطلوب (`SECOND_PERSON`).
- الافتراضي: `SECOND_PERSON` إذا كان في المعمل أكثر من مستخدم نشط، و`SELF` إذا كان
  شخصاً واحداً — لأن منع الشخص الوحيد من الاعتماد يدفعه لمشاركة حساب، وهذا أسوأ.
- النتيجة المُفرجة تُنسب دائماً إلى شخص مسمّى: `enteredById` و`authorisedById`
  و`authorisedAt`، ومعهما السياسة السارية وقت الإفراج (`policy` على النتيجة)، فلو
  غيّر المعمل سياسته بعد سنة، التقرير القديم يظل يشرح نفسه.
- الاعتماد مسموح لمدير المعمل/المالك فقط، ويُرفض لمن لا يملك الصلاحية أصلاً.

## الفاتورة

بنود الفاتورة تحمل ما يحتاجه الفاتورة الإلكترونية المصرية لاحقاً: بند مستقل لكل
تحليل، سعر الوحدة، الكمية، الضريبة، ومعرّف المريض. لا نبني منظومة ETA الآن، لكن
الشكل لا يمنعها.

## ما لم يُبنَ بعد

مسحة/مزرعة بقراءة نصية، أجهزة ASTM/HL7، ضبط الجودة اليومي، تقارير مجمّعة، وحجز
سحب منزلي بشاشة كاملة. كلها في خطة المرحلة الثالثة بالترتيب.

## قاعدة المسؤولية: النظام لا يقرر ولا يحسب (تحديث 17/12 بعد منتصف الليل)

صاحب المنتج اعترض على أي سلوك يجعل النظام مسؤولاً عن القرار. القاعدة كما وصلت
(نقلًا عن المحادثة، 12:26 ص): النظام لا يقرر ولا يحسب — يتصل بالجهاز، يأخذ النتيجة
التي أنتجها الجهاز، ويمررها كما هي بلا رأي من عنده، ولازم مسؤول يعتمد قبل أن يخرج
أي شيء.

ما يترتب على ذلك، وهو ملزم لكل ما يأتي بعده:

- **لا تحاليل محسوبة.** لا محرك معادلات، ولا قيمة مشتقة تُطبع كنتيجة (eGFR وLDL
  وA/G…). لو أراد المعمل eGFR فهو تحليل يُطلب من الجهاز مثل غيره. (هذا البند كان
  رقم 2 في الخطة، وحُذف.)
- **لا فعل تلقائي في أي مكان.** لا إرسال ولا إفراج ولا تصعيد ولا تصنيف يتحرك
  وحده. كل رسالة تخرج لمريض أو طبيب يعتمدها شخص مسؤول بالاسم، ويُخزَّن مع الرسالة:
  من اعتمدها، ومتى، وماذا رأى. الاعتماد الجماعي لنتائج اليوم مقبول إذا عُرضت القائمة
  التي يعتمدها؛ الإرسال الصامت غير مقبول.
- **إشعار الواتساب لم يبقَ تلقائياً.** كان في تعليم سابق «إشعار تلقائي عند الإفراج»،
  وهذا ملغى: الصار: نتيجة أُفرج عنها بواسطة شخص مسمّى ← يُجهَّز الإشعار ← يعتمده
  شخص مسمّى ← يُرسل. التعليم الأقدم لا يسري.
- **الفلاج يبقى، وسلوكه يذهب.** المقارنة بالمدى الذي ضبطه المعمل بيانات المعمل لا
  رأي النظام، فتبقى العلامة (منخفض/مرتفع/حرج). أما ما يُبنى عليها من سلوك فيذهب:
  لا منع تلقائي للإفراج، ولا تصعيد محسوب، ولا تصنيف حرج يجعل النظام يتحرك. الذي
  يعتمد النتيجة هو من يقرر من يحتاج اتصالاً، وقراره يُسجَّل باسمه.
- **سجل التنبيه يبقى، والأتمتة حوله تُلغى.** سجل «مين اتصل ومتى» وثيقة، لا شرط
  تنفيذي. الإفراج لم يعد يُمنع برمجياً بسببه: `releaseResult` ترجع عدد التنبيهات
  المفتوحة لمن يفرج، والشاشة تقولها بصوت عالٍ، والقرار قراره باسمه.
- **الجهاز أولاً.** واجهة الأجهزة (ASTM E1394 وHL7 v2، في الاتجاه الوارد أولاً) تنتقل
  إلى مقدمة القائمة، لأن ما وصفه هو بالضبط: الجهاز ينتج النتيجة ونحن نأخذها.

## لا رأي للنظام في القيمة (تحديث 17/12 — 12:39 ص)

صاحب المنتج أغلق النقاش بجملة واحدة: «ابعد عن قيم التحاليل، انت بتبني نظام إدارة
معمل وخلاص». هذا يلغي القراءة الأسبق (أن الفلاج عرض لمدى المعمل فيمكن أن يبقى).

**يُحذف نهائياً، لا يُخفى:**

- تسميات الحالة (طبيعي / مرتفع / منخفض / HH / LL) من التقرير وشاشة الإدخال وطابور
  الاعتماد وشاشة شغل المعمل.
- التصنيف الحرج التلقائي، وسجل التنبيه (LabAlert)، وشاشة القيم الحرجة، وسجل «مين
  اتصل».
- التصعيد المحسوب من وقت التنبيه، وتثبيت السطر الحرج، والشارة، والشريط الأحمر على
  التقرير.
- فحص الفرق (delta) لأنه مقارنة بين قيمتين يصنع منها النظام رأياً.
- أي تقييم Westgard أو نجاح/فشل لضبط الجودة. الضبط يبقى **سجلات فقط** يملأها
  المعمل، بلا حكم مرفق. (إن كان هذا يجعل الضبط بلا معنى الآن، فهذا يُقال لصاحب
  المنتج لا يُخمَّن.)

**يبقى، وهو كل علاقة النظام بالقيمة:** اسم التحليل، والرقم كما وصل من الجهاز أو من
الفني، والوحدة، والمدى المرجعي الذي ضبطه المعمل — جنباً إلى جنب بلا حكم. ومعه من
أدخله، ومن اعتمده، ومتى، وتحت أي سياسة، واسم الجهاز إن كان هو من أنتج الرقم. هذا
نظام إدارة: يحمل شغل المعمل ويسجّل ما فعله الناس، وليس له رأي.

**حرف الفلاج الخاص بالجهاز** يبقى إن وصل في الرسالة: يُخزَّن كما وصل ويُعرض كجزء من
كلام الجهاز — كلمة الجهاز لا كلمتنا. لا يُشتق، ولا يُبنى عليه فعل.

يبقى كما هو: بوابة الاعتماد، وسجل التدقيق، والتقرير، وواجهة الأجهزة، والمخزون،
والفروع، وتذكير الزيارة.

## الإشعار يحمل صورة التقرير المطبوعة (تحديث 17/12 — 12:41 ص)

«الصورة بتاعت التحليل اللي هتتطبع من النظام هي اللي هتتبعت، مش انت اللي هتنشئ صورة
بالقيم».

- الإشعار الخارجي لا يحمل نصاً فيه قيم ولا صورة مولّدة. يحمل **ملف التقرير الذي
  يطبعه النظام** نفسه، مرفقاً كما هو.
- وحدة الاعتماد هي الملف لا النص: الاعتماد يُربط ببصمة الملف (hash) وبايتاته، ويُرفض
  الإرسال إن كان الملف الذي سيخرج ليس مطابقاً بايتاً ببايت لما اعتُمد — بنفس منطق
  رفض النص المتغيّر.
- الملف المعتمد يُخزَّن مع الاعتماد ليُستخرج لاحقاً كما كان.
- نص الرسالة، إن وُجد، محايد بلا أي محتوى سريري: أن التقرير جاهز وأين يُستلم. نص
  ثابت يضبطه المعمل مرة واحدة، لا يُكتب لكل مريض.

## أسماء المعايير: التسمية الحالية

المعايير التي تُذكر في هذا الملف باسمها الحالي لا بأسماء سابقتها: **CLSI LIS1-A**
(بديل ASTM E1381) و**CLSI LIS2-A** (بديل ASTM E1394)، و**LIS2-A2** هو بروتوكول
المستوى المنخفض. أي شخص IT في معمل سيقرأ هذا الملف، فيجب أن يقرأ الأسماء التي
ستجدها في وثائق اليوم.

## خطة «زي الأنظمة العالمية» كما طلبها صاحب المنتج (17/12 — 12:41 ص)

الطلب ما زال قائماً بعد القيود الثلاثة، ويُلبَّى بقدرات إدارة لا بشيء يقرأ قيمة:

1. **كتالوج التحاليل ككيان مُدار**: تحاليل وأقسام وأسعار وزمن استجابة ونوع عينة
   وحاوية وباقات، **وسجل تغييرات**. تغيير سعر أو وحدة هو حدث بتاريخ سريان، لا تعديل
   يمحو التاريخ بهدوء — وهذا يحمي الفاتورة التي تنسخ السعر وقت الطلب.
2. **الطلب والفوترة من أوله لآخره**: من طلب، والتكلفة، وسعر الباقة، ونصيب المريض
   والجهة، والإيصالات، وفاتورة يقفلها موظف الاستقبال.
3. **سحب العينات من المنزل**: مواعيد، عنوان، فني سحب، ورحلة العينة عائدة للمعمل.
4. **الفرع إلى المعمل المركزي**: نقل ببيان (manifest)، وحالة يستطيع موظف الاستقبال
   الرد بها على الهاتف.
5. **مخزون الكواشف**: لوطات، صلاحية، استهلاك لكل تحليل، تحذير قبل النفاد.
6. **بوابة الطبيب**: مرضاه، آخر زيارة وآخر تحليل، التقرير الذي طلبه، وتذكير زيارة
   يرسله هو.
7. **بوابة المريض**: طلباته وتقاريره، والتقرير كما طبعه النظام.

كل ما سبق سجلات وحركة شغل. لا شيء فيه يكوّن رأياً في قيمة.

## الخطة بعد المرحلة الثانية: ما يفرّق معملًا ناضجًا عن شاشات

الطلب: «خليه زي الأنظمة العالمية». لا يعني شاشات أكثر، بل القدرات التي تفرّق نظام
معلومات معمل ناضج عن تطبيق CRUD بشكل معمل. تُبنى بالترتيب التالي، وكل واحدة بإثبات:
اختبار يفشل بدونها، وصورة شاشة لما يراه إنسان، وذكر المصدر الذي استُمدّت منه القاعدة.

1. **واجهات الأجهزة.** ASTM E1394 وHL7 v2 وارد أولاً: الجهاز يعطي النتيجة، تُسجَّل
   على العينة والبند الصحيحين بلا تفسير مضاف. ثم ثنائي الاتجاه: الجهاز يطلب الشغل
   فنرسل الطلب ومعرّف العينة. لا يوجد عندنا محلل، فيُبنى محاكي يتكلم البروتوكولين
   عبر TCP ويُثبت الحلقة ضده، بما فيها الحالات القبيحة: نتيجة لعينة لم نرسلها، إرسال
   مكرر، قيمة خارج ما نعرفه، وانقطاع الاتصال في منتصف التشغيل.
2. **بوابة الاعتماد لكل ما يخرج.** كل رسالة أو تقرير يخرج لمريض أو طبيب يمر بخطوة
   اعتماد مسجّلة: من اعتمد، ومتى، وماذا رأى (نص الرسالة/قائمة النتائج كما عرضت).
3. **تذكير الزيارة (لطبيب).** الطبيب يرى آخر زيارة للمريض، وآخر تحليل ومتى كان، وله
   فعل واحد لإرسال تذكير زيارة. التذكير فعل الطبيب نفسه، فهو الاعتماد، ويُسجَّل باسمه.
4. **ضبط الجودة.** مواد ضبط بهدف وانحراف معياري، مخطط Levey–Jennings لكل تحليل
   ولكل جهاز، وقواعد Westgard (1-3s، 2-2s، R-4s، 4-1s، 10x). الضبط بيانات المعمل
   وحكمه، لا حكم النظام؛ لذلك **لا قفل تلقائي على الإفراج**: حالة الضبط تظهر لمن
   يعتمد النتيجة وتُسجَّل مع النتيجة المُفرجة، والقرار قراره. (القفل التلقائي الذي كان
   مطلوباً قبل تحديث المسؤولية أُلغي.)
5. **زمن الاستجابة (TAT).** وقت موعود لكل طلب مشتق من أبطأ تحليل فيه، قائمة متأخرات
   لكل قسم، وقياس لما حدث فعلاً. القائمة شاشة، لا تقرير لا يفتحه أحد، ولا تصعيد تلقائي.
6. **مخزون الكواشف.** لوطات بصلاحية، استهلاك لكل تحليل مشتق من الكتالوج، تحذير قبل
   نفاد الكاشف. التحذير إشعار لشخص، وليس منعاً تلقائياً لتحليل.
7. **سجل التدقيق كسجل قانوني.** كل تغيير في نتيجة أو تقرير أو سعر يُضاف ولا يُحذف،
   بمن ومتى ولماذا لأي تغيير في قيمة مُفرجة، والتقرير المعدَّل يقول ذلك على وجهه.
8. **معمل مركزي وفروع.** الفرع يسحب والمركزي يفحص: نقل عينات ببيان (manifest)، وحالة
   يستطيع موظف الاستقبال الرد بها على الهاتف، وقائمة أسعار لكل فرع إن احتاجت السلسلة.

### تصحيح قرار سابق: مخزون الكواشف يبقى

«شيل نظام الصيدليات» كان يعني مخزن الأدوية: صرف دواء لمريض (صيدلية، خروج). مخزون
الكواشف والضوابط والمستهلكات جزء من كل LIS جدي، وهو داخل المعمل (استهلاك كاشف لإنتاج
نتيجة)، ويبقى. الفرق ليس الجدول بل الاتجاه: صرف للمريض مقابل استهلاك لإنتاج نتيجة.

### المصادر التي ستُذكر مع كل بند

Westgard (قواعد الضبط متعددة القواعد)، ASTM E1394 وHL7 v2 LIS2-A2 (واجهات الأجهزة)،
ISO 15189 (متطلبات الجودة ومعمل التحاليل الطبية). تُذكر الروابط عند بناء كل بند.

## واجهة الأجهزة: كيف تُشغَّل وتُجرَّب

- `POST /api/lab/instruments/ingest` — يتوقع هيدر `x-instrument-token` (توكن المعمل،
  في `Clinic.instrumentToken`) وجسم `{ protocol: 'ASTM'|'HL7', message }`. يرجّع
  `outcomes` لكل مشاهدة و`ack` بصيغة البروتوكول نفسه.
- `scripts/instrument-listener.mjs` — يفتح TCP (افتراضي 5100)، يجمع الرسالة حتى
  نهاية الإطار (ETX للـASTM، FS للـHL7)، يمررها للتطبيق، ويكتب الإقرار على نفس
  الاتصال. لا يحلل ولا يخزن: التحليل والتخزين في مكان واحد.
- `scripts/instrument-sim.mjs` — محلل وهمي يرسل الحالات القبيحة: نتيجة مقبولة، نفس
  الإرسال مكرراً، عينة لم نرسلها، كود تحليل مش مطلوب، قيمة غير قيمة، ورسالة HL7
  مقسومة على حزمتين.
- نتيجة الجهاز تُخزَّن كما وصلت: `source='INSTRUMENT'`، و`instrumentFlag` حرف
  الجهاز كما أرسله، و`enteredById = null` لأن أحداً لم يكتبها. لا تفسير مضاف.

## Billing: the bill is the quote

A lab order creates its invoice in the same transaction. The invoice total is the order's total —
the lines' prices plus the home visit — so the number the desk said out loud is the number the
patient owes, and no screen re-derives a price from the catalogue afterwards.

The split always adds up. Whatever a company or an insurer covers, the patient's share plus the
payer's share equals the total, and a split that does not is refused. The split cannot be changed
once money has been taken against it, because the receipts already issued were issued against the
old one.

Money in is recorded, never inferred. Payments are the source of truth, each with its own receipt
number and the person who took it; the invoice closes exactly when its payments equal what the
patient owes, and an overpayment is refused rather than parked as a credit this system does not
model. An invoice with money against it is not voidable — that needs a refund, which is a
different document and not built yet.

The shift close-out counts payments recorded in a window, not invoices issued in it: a bill raised
at four and paid at six belongs to the shift that took the money.

Nothing in billing forms an opinion about a result. An invoice knows what was ordered and what it
costs; it does not know what the tests said.

## A discount is a line, not an edited total

Every lab in Egypt gives a discount, and a system that cannot show «خصم 50 ج.م» gets worked around
by someone editing the total somewhere worse. So a discount is recorded on the bill with its
amount, its reason and the person who gave it, and it is subtracted from the quote the bill was
opened with — never from the catalogue, and never by rewriting a line's price.

It is applied before the split, so the shares still add up to what the patient owes: a payer
covering a third of a 9000 bill covers a third of a 7500 one, and the patient's share is the
remainder. A discount cannot be added once money has been taken against the bill, because the
receipt in the patient's hand was issued against the old total.

## The receipt

A payment produces a receipt the patient takes away: the lab's letterhead, the receipt number,
what was paid and by which method, what is left on the bill, and who took the money. It carries no
test names and no values — a receipt is a money document that travels in a pocket, and what a
patient had tested is nobody else's business. It prints through the same browser print pipeline as
the report (scripts/receipt-pdf.mjs), on A5.

## Counting in Arabic

A count is written in Arabic, not as a number beside a bare singular: تحليلين for two, 6 تحاليل for
three to ten, 11 تحليلًا from eleven to ninety-nine, and the singular again at a hundred. One helper
(`src/lib/arabic-count.ts`) holds the forms for the things this product counts — tests, receipts,
invoices, samples, patients, visits, payments, appointments — and every screen uses it, so the same
count never appears two ways. «6 تحليل» is machine Arabic, and the person who owns the lab reads it
as a product that was not made for him.

## One numeral style per document

The lab's numeral setting decides every digit on a document, money included. A receipt that prints
its date in Arabic-Indic digits and its amounts in Latin ones looks like two documents stapled
together. Dates are formatted with Latin digits and then converted, so the setting is applied once,
in one place, on both the report and the receipt.

## Tax: a column now, a rule later

`LabInvoice.taxMinor` exists and the receipt prints a tax line when it is not zero. Nothing charges
tax today; the column is there so the document does not have to be reshaped when the ETA e-invoice
work reaches the lab.

## Home collection

A home visit is its own object, not an order with a flag on it: it has a collector, a stop number,
and a life of its own — it happens, it is missed, it is rebooked. The visit is opened in the order's
own transaction, for the window the desk sold, because the window is what the patient was told and
what a route is built from.

The moves are fixed and enforced in one place: REQUESTED → ASSIGNED → COLLECTED → RECEIVED, with
MISSED reachable from requested or assigned (and a reason required, because the reason is what the
desk rings the patient about), and a missed visit reopenable. A visit cannot be collected before
someone is assigned to it, and a received visit is a dead end — there is nothing left to record on
the road.

The order follows to COLLECTED when it was still waiting for a sample. What happens after the box is
back at the lab is accessioning, which is the lab's act and not the road's, so the visit does not
move the order past that.

The route sheet is what the collector carries: the day's stops in order, the window, the address,
the phone, and the tubes to take. It names no test and shows no value — it is printed, it leaves the
lab, and at the time it is printed the results do not exist yet. `scripts/route-pdf.mjs` prints it
through the same browser pipeline as the report and the receipt.

## A label before the sample

A home collector labels the tube at the patient's door, and a report number is not something a
scanner reads. So the tubes are created — with their accession barcodes — when the visit is
assigned, in the LABELLED state: the sticker exists, the sample does not yet. The barcode is printed
on the route sheet beside the stop. Collecting the visit turns the labels into COLLECTED samples,
and accessioning reuses them rather than printing a second set.

A LABELLED tube is not a sample: accessioning ignores it when deciding whether an order line has its
sample, because a printed sticker has never filled a tube.

## A barcode that scans

The accession is what the lab matches a specimen on, so it is printed as a scannable Code 128
symbol, not as characters: a number a person reads and types at a patient's door is how tubes get
mismatched. The symbol carries the accession alone — the tube type sits beside it as text, because a
scanner reads the whole run and a label of «L261217CF65E5 · SERUM» is a string the lab never matches
on.

The symbol is drawn by jsbarcode in the browser, so the same page that prints is the page that draws
it. It is checked by decoding the printed page, not by trusting the encoder: the labels and the route
sheet are rendered to PNG through the print pipeline and read back with an independent decoder
(zxing-cpp), which returns Code 128 and the exact accession for every symbol on the page. A symbol
that does not scan is worse than no symbol, so this check is the gate.

## How the sticker reaches the tube

A route sheet is A4 and a tube is not. The labels are a separate print — «ملصقات الأنابيب», one
label per tube on an A4 sticker sheet, with the patient, the accession symbol, the tube type and the
window on each. The route sheet says so on its face, because a collector who has the route and not
the labels cannot label a tube at the door, and an unlabelled tube is a specimen nobody can trace.

## What a tube sticker carries

Patient, accession symbol and text, tube type, and the date the sample was taken. Not the visit
window: once the tube is drawn the window is spent space, and the sticker has to survive the trip to
the lab. The label sheet's date is dd/mm/yyyy like every other printed page.

## The manifest, and why a box will not close

A branch draws blood it cannot run, so the specimen travels, and the manifest is the paper that says
what left, with whom, and what arrived. Its one job is that no sample goes unaccounted for: every
barcode in the box ends as received, missing or rejected, and a missing or rejected sample says why.
The box refuses to close while any barcode is still unanswered — a closed box with an unanswered
barcode is a sample nobody can find later.

The manifest prints the accession as a scannable symbol with the patient and the tube beside it, and
the label on the tube carries the same site name, so the sticker and the manifest agree about where a
sample came from. Neither carries a value.

## The shelf

Reagents, controls, calibrators and consumables are stock, not clinical facts. The system records
what arrived (lot number, expiry, quantity), what was taken (consumption, disposal, count correction)
and what is left; it does not decide whether a result is valid because of a lot, and it never
computes a test.

Every change to a lot's balance is a movement row: who, when, how many and why. A lot is never taken
below zero, and an expired lot is disposed with a reason rather than consumed — a test run on an
expired reagent is a result nobody can defend. The reorder line is the lab's own number per item; the
screen says where that line is, it does not forecast.

The count sheet is the paper a person carries to the shelf: every active item and its lots, what the
system thinks is there, and a blank for what is actually there. The difference is entered as a count
correction with a reason, so both numbers stay in the ledger.

## Expiry is the point

A lot within two months of its expiry is named on the shelf and on the count sheet («ينتهي قريب»),
because two months is the order lead time and that is the last moment the lab can act. Expired lots
are named too («منتهي»), and they are kept out of the usable total: expired boxes sit on the shelf but
they do not cover the next run, and the reorder line is measured against usable stock. The count sheet
says which lots are expired so the person counting is not counting them as stock.

A movement row carries the date and the time in the lab's numerals, not a bare clock: a movement from
last month must not look like this morning's.

The expiry on a receive form is typed dd/mm/yyyy and validated, not taken from the browser's date
widget: that widget renders in the browser's locale, and a month-first entry on a reagent expiry is
exactly the failure this module exists to prevent.

## The referring doctor's door

A doctor outside the lab gets a login of their own (DoctorUser), not a staff account: their session
reaches the orders they sent and their own patients, and nothing else in the clinic. The scope is in
the query — an order that is not theirs is not "forbidden", it does not exist for them (404).

A report is visible only when the lab has released it. A result that is entered but not signed out
shows as «لسه» with no value and no range: a draft in front of a referring doctor is a number the lab
has not signed, and the signature is the whole point. The screen says so in words rather than leaving
a blank column to be interpreted.

A doctor orders only for a patient who is already theirs (someone they have sent before), and the new
order carries their name as the ordering doctor.

## The patient's file number

The number a receptionist says out loud and a patient quotes on the phone is the lab's own sequence:
per clinic, from 1, assigned in creation order, never reused, unique per clinic. It is printed on the
report header and on the paper, shown on the worklist, and searched at reception.

It is not a database id and must never be derived from one. The printed report used to carry
`patient.id.slice(-6).toUpperCase()` under the word «ملف»: it looked like a file number, could
collide, could not be searched reliably, exposed part of an internal key, and would change for every
patient if the id scheme ever changed. Nothing about it looked broken, which is what made it the
worst defect on the paper.

## The paper is Arabic

The authorisation footer on the printed report is Arabic: «أُدخلت من الجهاز … اعتمدها … في …». A device
name stays Latin because «Cobas c311» is a proper name; everything around it is Arabic.

## One statement per fact on the paper

A report says who approved it once, and says when it was released once. An earlier change added the
Arabic authorisation footer beside the English one instead of replacing it, so the printed page
carried two authorisation sentences and two release sentences in different words — worse than one
statement in the wrong language, because a reader cannot tell which one governs.

Times on paper are 24-hour with no ص/م: a day-period marker next to a date in an RTL line reorders, and
the same event must read the same on the screen and on the paper. Each of the four dates (order,
collection, lab receipt, release) gets its own labelled line, so a label never ends a line with its
value on the next.

The document is Arabic. Fixed English labels («Laboratory Report», «Issued by», «Page 1 of 1») are
gone; Latin survives only for a device's proper name and for a name entered in Latin. A person's name
is never transliterated automatically: it prints as it was entered.

## The patient's own portal

A patient signs in with their own account and sees the orders that name them and nothing else. The
scope is in the query, not in a filter applied after it: `patientOrders` and `patientOrder` both select
`patient: { patientUserId }`, and an id belonging to another patient returns 404 rather than a page that
says "not yours" — a distinguishable refusal would confirm that the order exists.

A report shows its values only after it has been released. An unreleased order still appears, because
the patient is waiting for it, and it says so in words: «لم يُعتمد التقرير بعد. تظهر القيم هنا بعد
اعتماد المعمل وإفراج التقرير.» No value, no number, no placeholder that could be mistaken for one.

The portal carries no flag, no colour, no classification, no "normal"/"high", no delta and no
interpretation, on any screen — the same rule as the paper. A released value is the number, its unit
and the range the lab reported, and beside it who approved the report and when.

The header of a report carries the file number and the four dates the paper carries (order, collection,
lab receipt, release), in the same words and the same numeral style, so the screen and the paper cannot
disagree about the same order.

The mobile navigation strip shows the drawn mark for each destination and the name only for the one you
are on: seven labels do not fit at 390 px, and a strip that cuts the last one in half reads as broken.
The mark is the glyph, never the icon's dictionary key — an earlier build printed «mail receipt heart lab»
as text because it rendered the key.

## The lab edition's patient portal has the lab's destinations, and only those

The clinic edition's patient portal has a doctor directory, an appointment list, a prescription list and
a clinical file. A laboratory has none of them. In the lab edition the sidebar and the phone strip carry
four destinations — الرئيسية، تحاليل المعمل، فواتيري، رسائلي — and the clinic pages answer 404 rather than
rendering a clinic screen to a laboratory's patient: hiding a link is not the same as not having the
page. A destination is current for its own page and for anything under it, so a report at
/patient/lab/5 still marks «تحاليل المعمل»; without that the strip marked nothing on the one page a
patient actually opens.

## Known gap: the patient cannot yet take their report away

A released report can be read on screen and cannot be printed or downloaded from the patient portal.
The blocker is the print renderer: Chrome's print-to-PDF stores Arabic in visual order, so a PDF made
that way extracts as reversed text (docs/PRINT-TEXT-LAYER.md). Handing a patient a file whose text
layer is backwards would be worse than handing them nothing, so the button is not there until the
renderer migration lands. This is a gap with a named blocker, not a decision that a patient does not
need their report.

## A constraint lives in the schema, not in one edition's migration

The file number's unique index was written into the clinic migration by hand and never declared in
`prisma/schema.prisma`. An edition's baseline is generated from that schema, so the lab baseline was
created without the index and a lab could have given two patients the same number. The database test
that creates a duplicate caught it; `src/lib/__tests__/edition-schema-parity.test.ts` now fails the
build if the schema or either edition's migrations lose it.

## Proof databases are built by a script

`scripts/proof-db.sh <database> [lab|clinic]` drops, creates and applies every migration of the edition
with psql. It exists because a proof database was once hand-migrated and drifted: missing the
file-number migration, it failed twelve clinic files with "The column Patient.fileNo does not exist"
until someone ran psql by hand. A proof database is built by a script, never by memory.

## Two gaps the lab patient portal has, and why the buttons are not there

**No invoice.** «فواتيري» in the patient portal reads the clinic's `Invoice` table. The lab bills through
`LabInvoice`, and there is no patient-side read of it, so in the lab edition the screen opened on «لا
توجد بيانات بعد» for a patient whose bill exists at the desk. A destination that opens an empty room is
worse than one that is not there: it is out of the lab nav and answers 404 until a lab-invoice read
exists.

**No messages.** «رسائلي» is the clinic's patient-to-doctor chat: threads are titled by doctor, the
composer writes into a doctor's thread, and the empty state asks the patient to book a doctor. A
laboratory has no doctors. A lab patient currently has no way to write to the lab at all; that is the
gap, and the screen is not pretending otherwise.

## One form for an amount, decided once

An amount is rendered as a single isolated left-to-right run whose text is «ج.م 120.00» — currency
first, then the digits, with a no-break space between them. Inside the run that places the currency on
the left and the digits on the right, so a reader going right to left meets the number and then its
currency: «120.00 ج.م», the way an amount is read in Arabic, and a column of amounts lines up on the
right edge of its digits.

Measured at 390 on the patient's invoice list, in pixels: «مطلوب» occupies 193–225, and the amount run
occupies 133–189 with «ج.م» at 133–169 and «120.00» at 169–189. Read left to right the currency comes
first; read right to left — the direction the sentence is in — the word comes first, then the figure,
then its currency. The string in the DOM is «ج.م 120.00» and that is not the reading order.

The currency sits inside the same isolated run as the digits, so no isolation boundary can ever fall
between a figure and its unit. A number separated from its currency is the same defect as a reference
split across two lines, and worse on money, because the reader still thinks they know the figure.

One function produces the string — `amountRun` in `src/lib/money.ts` — and one component renders it,
`<Money>`. The receipt used to build its own (`(minor / 100).toFixed(2)` plus the currency), which is
how it came to print «1234.00 ج.م» while the screen showed «1,234.00 ج.م»; it calls the same function
now. The four places that must agree — the list's pill, the invoice detail's table row, the detail's
totals box, and the printed receipt — produce the identical string.

## References, numbers and amounts each have one component

`<Phone>` for a number a person dials, `<Ref>` for a reference someone reads out or types (invoice,
file, report, order, barcode, accession), `<Money>` for an amount. Each isolates the value as one LTR
run, never wraps it, and uses tabular figures. `phone-bidi.test.ts` counts every hand-written
`dir="ltr"` against a baseline that may only shrink; a new raw value fails the build with its file and
line. No patient-facing screen and no printed page is in that baseline — the 40 remaining sites are
the desk's own screens, and each conversion shortens the list.

## An edition's own files live in src/editions, and the copies are build output

The clinic edition's pharmacy, prescriptions, visits and vitals files used to sit in the tracked tree
at `src/app/...`. The lab prepare step removes the other edition's files from the working tree so the
build cannot include them — which made every session start with seven tracked-file deletions that one
`git add -A` would have committed, taking the clinic's files off the branch. It nearly happened twice,
and a rule kept in my head is not a guard.

They live in `src/editions/clinic/src/` now, where that edition's other exclusive files already were,
and every copy the prepare step makes is gitignored (with `[id]` segments escaped: gitignore reads
brackets as a character class, which is how the first version of the list silently failed). A prepare
changes no tracked file at all: `git status` is empty after `prepare lab` and after `prepare clinic`,
and both suites are green in the tree each prepare produces — 452 in the lab, 491 in the clinic.

`scripts/check-edition-commit.mjs` and `.githooks/pre-commit` remain as a second line: the hook refuses
a commit that deletes tracked files unless `EDITION_PRUNE=1` says the deletion is intended. It is a
second line rather than the guard because this environment disables hooks (`core.hooksPath` is set to
`/dev/null`); the durable fix is that there is nothing left to delete.

## One register: Modern Standard Arabic

The owner's decision: «من الرسالة دي، كل سلسلة جديدة بالفصحى» — from that message on every string is
MSA, on screens, pills, empty states, error messages and every printed page. The patient portal was
written in MSA from the start so it never needs sweeping.

`msa-register.test.ts` enforces it. The markers are matched as whole words, never as substrings — a
test that flags «كمان» inside a proper name teaches people to ignore it — and each marker carries the
MSA it stands in for, so the failure message says what to write instead: مش → ليس/غير، لسه → بعد،
مفيش → لا يوجد، اللي → الذي/التي، دلوقتي → الآن، كده → هكذا، عايز → أريد، حاجة → شيء، محتاج → يحتاج،
جرب تاني → أعد المحاولة.

The sweep runs in stages, each ending green rather than leaving a failing gate on the branch. This stage
covered the screens the lab edition ships: the patient portal, the doctor portal, and the lab's own
screens and their messages («مفيش» → «لا توجد»، «مش قادر أسجل الحركة» → «تعذر تسجيل الحركة»، «اللي هيسحب»
→ «المسؤول عن السحب»، «لسه مستحق» → «مستحق بعد»). The baseline went from 257 to 200, and what remains is
the clinic edition's own desk screens — billing, appointments, the doctor directory, settings — and the
printed strings, which are the next stage.

## The register, stage two: the paper, the not-found page, the desk's money screen

The printed strings and the lab's own messages are MSA now: «لا يُغلق الصندوق حتى يأخذ كل باركود رداً»،
«يُعد للإتلاف لا للاستخدام»، «عدّه / راجعه» on the count sheet, «هذه الورقة للتوزيع فقط — لا تحمل أي
نتيجة أو قيمة»، and the server messages a person reads as red text: «تعذر إعادة…»، «لا يمكن إضافة خصم
بعد تحصيل مبلغ»، «الطلب لم يُفرج عنه بعد».

Substitution was not enough everywhere. «لسه مستحق على» became «مستحق بعد على» in the first pass, which
is a word swap and not a sentence; it reads «غير مسدد على ٣ فواتير» now. The same re-reading changed
«الدرج مش بيتقفل غير لما الطرفين يعدّوا» to «لا يُغلق الدرج حتى يُحصي الطرفان»، and «مفيش درج مفتوح —
الكاش مش هيتقبل» to «لا يوجد درج مفتوح — لا يُقبض النقد حتى تفتحه بالعهدة». Where the map's output read
like a translation, the string was written rather than substituted.

`src/app/not-found.tsx` answers a mistyped link in Arabic — «هذه الصفحة غير موجودة» with a way back —
instead of Next's English default.

The baseline is 124 sites, down from 218: the clinic desk's appointments and doctor directory, settings,
cash and the remaining API messages.

## The register is finished

The baseline is empty. Every user-facing string in the product — screens, pills, empty states, error
messages and the paper — is Modern Standard Arabic, and `msa-register.test.ts` fails the build on the
first colloquial marker that comes back. The marker list grew during the sweep as the list itself
exposed gaps: «النهاردة»، «بكرة»، «امبارح»، «عشان»، «خلاص»، «مستني»، «مقفول» were as colloquial as the
words the owner named and were hiding behind words he did not.

Two things the sweep taught, both now written down: a substitution table gives a defensible first pass
and a bad second one, so every changed sentence was read in its screen and rewritten where it read like
a translation («لسه مستحق على» → «غير مسدد على»؛ «الدرج مش بيتقفل غير لما الطرفين يعدّوا» → «لا يُغلق
الدرج حتى يُحصي الطرفان»)؛ and tests that assert a sentence have to change with it — three did
(`clinical-visits-screen`, `expiry-warning`)، which is the cost of a register the whole product shares.

## The register covers every edition in one run, and the pattern is part of it

The owner found «العينة اتسحبت» on the doctor portal while `msa-register.test.ts` was green with an
empty baseline. The list was words and the mistake was a construction: the Egyptian passive (اتـ +
verb) — اتسحبت، اتقبض، اتحول، اتعمل، اتبعت، اتلغى — is one shape nobody thinks to list. The test now
carries PATTERNS beside MARKERS: the passive, the demonstratives (دي، ده، دول، ديه) and the Egyptian
present/future prefixes (بياخد، هيفضل، عنده، محتاجين…), with the MSA words that legitimately begin with
اتـ allowed (اتصال، اتفاق، اتحاد، اتركها) so the rule stays usable. Against a tree the word list had
already swept it found 18 more lines in 15 files.

The claim broke a second time because the lab run could not see the clinic tree: the clinic edition's
pharmacy and prescriptions screens still spoke Egyptian under a green lab suite. The test now scans
every edition's originals — `src/editions/<edition>/src` — and skips the prepared copy of a file in
favour of its original, so one run covers every edition and no edition can be green while another is
red. That pass found 17 lines in 6 clinic files; all are rewritten, and the clinic baseline is empty
too.

A batch is «الدفعة», not «لوط». The register is MSA and «لوط» was the last borrowing standing; «دفعة»
is the ordinary MSA word for a batch of stock and reads naturally in «رقم الدفعة» and «الدفعة
منتهية». The column stays `lotNo` in the code. If the trade term is wanted back it is one map entry
(`COUNTS.lot`) and five messages, not a sweep.

The shelf's own words: a pipette tip is «أطراف ماصة 1000 ميكرولتر», not «تيبس 1000 ميكرون» — stiffness
measured in microns — and «كالوبريتور» is not a word: «محلول معايرة»، with «كنترول» becoming «محلول
ضبط».

Captures come from a database built by the seed. `scripts/capture-set.mjs` reseeds the demo from
`prisma/seed-lab.mjs` before it takes a picture, because a screenshot cannot tell you the row it shows
is older than the code that writes it.

## The rounding was live, and the seed could not show it

The desk's billing screen formatted money itself — `(minor / 100).toFixed(0)` plus a literal «ج.م» — so
every balance on the screen where money is decided was rounded to whole pounds while the receipt printed
the piastres. It was not a hypothetical: discounts, tax and payer shares are computed in basis points
against minor units (`money-units.ts`, `doctor-share.ts`, `credit-notes.ts`), so a 15% share of 95.00 is
14.25 and the screen showed 14. There is no production data to reconcile — this is a demo repository —
but the defect was live for anyone who ran it, and the reason the capture set never showed it is the
seed: every balance in `seed-lab.mjs` happens to be a whole number of pounds. A demo that cannot produce
the case is not evidence that the case cannot happen.

`money-one-formatter.test.ts` is the guard: a currency literal in code outside a file that imports
money.ts fails, and so does turning a …Minor value into pounds with `toFixed(0)`. The print layer gets
its own entry point, `moneyText`, because a PDF line is drawn left to right and needs the digits before
the currency — same formatter, different order, and only one place that knows either.

## الفحص الذي كان يفشل مرة من ثلاث — وُجد وأُصلح (17/12)

كان اختبار واحد يفشل مرة كل عدة تشغيلات بلا اسم. السبب لم يكن زمن الساعة ولا حالة مشتركة بين
الاختبارات، بل **ترتيب غير حتمي**: الاختبار يسأل «آخر حركة على الدفعة» بـ`orderBy: { at: 'desc' }`
وحده، وحركتا الاستلام والتصحيح تُكتبان في نفس المعاملة الثانية وغالباً في **نفس المللي ثانية**.

قياس على 120 محاولة: 57 مرة وقعت الحركتان في نفس المللي ثانية، وفي 51 مرة رجّع الاستعلام صف
الاستلام بدل التصحيح — أي أن الفشل كان يحدث في نحو 40% من المحاولات، ويختفي عند إعادة التشغيل
لأن الصف الذي يختاره المخطط عند التعادل غير مضمون.

**الإصلاح:** فاصل تعادل `[{ at: 'desc' }, { id: 'desc' }]` في الاستعلام، وفي `listSupplies` حيث
تُعرض آخر 20 حركة — أي أن الشاشة نفسها كانت قادرة على عرض تاريخ مخزون بترتيب خاطئ. بعد الإصلاح:
0 خطأ في 120 محاولة مع 58 تعادلاً، ثم خمسة تشغيلات كاملة للـsuite، 465/465 في كل مرة.

**الدرس:** الاختبار لم يكن يعرف أنه يعتمد على ترتيب غير محدد، والبوابة كانت تُعلّم إعادة التشغيل.
آلة حفظ التقرير (`.vitest-report.json` + `scripts/last-test-failure.mjs`) هي التي أعطت الاسم في
التشغيل الثالث، ومن ثم أمكن الحل.

## كل ترتيب زمني له فاصل تعادل (17/12)

الفحص المتقطع كشف صنفاً لا حالة: أي استعلام يرتّب بعمود وقت وحده ثم يأخذ أول صف، حكمه يعتمد على
ما يشاء المخطط عند التعادل — ومعمل يكتب أكثر من صف في المللي ثانية الواحدة أكثر من عيادة.

**المسح:** كل `orderBy` بعمود وقت واحد في النسختين حُوّل إلى `[{ field: 'dir' }, { id: 'dir' }]`
— 38 ملفاً، بينها مسارات يقرأ منها إنسان قراراً: تقرير المعمل، بوابة الطبيب، بوابة المريض،
الإيصالات، دفتر النقدية، إشعارات الواتساب، مخزون المستلزمات، والتحويلات. كلاهما يمرّ tsc،
والـsuite خضراء في النسختين (lab 465، clinic 492 + 12 متجاوزة).

**`lastMessageAt`** (قائمة محادثات) أُصلح مع المسح: قائمتان بنفس وقت آخر رسالة تُعرضان بترتيب
يختلف بين تحميل وآخر.

**`reportNo`** لا يحتاج فاصلاً، والسبب مكتوب: `@@unique([clinicId, reportNo])` على `LabOrder`،
والاستعلام في `src/lib/lab/orders.ts` مقيّد بـ`clinicId`، فلا يمكن أن يتعادل رقمان داخل معمل واحد،
ولا يوجد استعلام يعبر المعامل.

**ما بقي بلا فاصل، وهو مُدرج لا صامت** (21 موضعاً، مفاتيح غير زمنية: الاسم، الترتيب، الفئة،
الموضع، `id` نفسه): التعادل فيها بين صفوف متساوية الاسم أو الفئة، وأثره ترتيب عرض لا حكم على رقم.
تُصلح عند أول لمسة على الشاشة التي تعرضها.

## One command per edition, and the checks that belong to it

`bash scripts/verify.sh clinic` and `bash scripts/verify.sh lab`. The edition decides three things and
nothing else forks: which schema migrates from zero, which edition's files are prepared, and which
app-level checks run at the end. The clinic harness registers the first clinic, so it belongs to the
clinic; the lab's two print doors and its approved report belong to the lab.

Two things this found the first time it ran, both worth keeping:

- **A stale `.next` reads as a type error.** Next writes the route types it typechecks against into
  `.next/types`, so a tree prepared for one edition and typechecked with the other edition's `.next`
  fails on pages that no longer exist. The directory is cleared after prepare; the build regenerates it.
- **A drifted harness reports a defect that does not exist.** Two clinic harness checks were older than
  the routes: one read `shift.id` where the route answers `row.id`, and one posted a purchase without the
  expiry the route requires. Both read as product failures and neither was one. The owner's rule, in his
  words: *«Treat scripts/ as product code — when a route's response shape changes, the harness changes in
  the same commit, or the gate becomes noise.»* After the second false alarm people stop reading it.

The lab's gate ends with two checks that only exist there, and they cover different things:
`scripts/check-doors.mjs` proves the lab's screen and the doctor's portal print the same document (and
that the other doctor is refused it), and `scripts/check-report-golden.mjs` proves the document is still
the one that was approved — the case the doors check is blind to, because a change in `<ReportDocument>`
moves both doors together and the diff still passes.

## Printed reports are rendered, not printed by a browser

A PDF that comes out of Chrome's print pipeline writes Arabic in visual order: a haraka detaches from
its letter, a lam-alef ligature loses its alef, and the words come back reversed when the text is
extracted. A lab may have to defend a report, so the print path is a renderer of its own:
`scripts/print-report.mjs` takes the DOM the screen shows, with the page's stylesheet, renders it with
WeasyPrint, and then `scripts/pdf/text-layer.py` rewrites each font's ToUnicode from the font's own cmap.
The rewrite is glyph-keyed: one glyph id, one character, and a glyph id the font claims for two different
characters stops the run instead of being guessed. Only the text layer changes; the test asserts the
rendered pixels are identical before and after the pass.

Rejected engines, each tested on the same strings: wkhtmltopdf writes presentation forms in reverse;
LibreOffice writes no text layer at all; fpdf2 with uharfbuzz loses the lam-alef alef and whole lines.

The print stylesheet states the report's two columns outright. The screen gets them from a Tailwind
utility inside a media query, which the renderer does not honour — and a stacked identity block costs
four lines on every report, which is the difference between one page and two for a report with many
tests.

Known limitation, not a defect: extracting text from the page still assembles lines the way positioned
boxes allow — a colon can lead its label, digits can precede the word they belong to, a shadda can land
on its own line. The characters are right and copying a word gives the word; the line assembly is
inherent to extracting RTL from a page built of boxes, and the browser's own print path had the same
class of problem.

## Running it on Vercel or Cloudflare with Supabase

**What this section can and cannot do.** It cannot deploy anything: there is no Supabase project, the
owner creates it, and nobody should paste a connection string into a chat. What it is, is the runbook:
the steps from an empty project to a running lab edition, in order, so that when the project exists the
deploy is one sitting rather than an investigation.

**The one thing that must not happen.** Until a prior cross-border transfer permit exists, this deploy is
a preview on test data only. Egyptian law (PDPL 151/2020) requires the permit before personal data leaves
the country, and a lab's database is patients: names, national IDs, phone numbers, results. A Supabase
project in Frankfurt is a transfer. Demo data is not.

### 1. The database

1. Supabase → New project. Region: the closest to Egypt (Frankfurt, `eu-central-1`). Save the database
   password; it is shown once.
2. Project Settings → Database → Connection string → URI. Take **two**:
   - **Transaction pooler, port 6543** → `DATABASE_URL`, with `?sslmode=require&pgbouncer=true&connection_limit=1`.
     The app talks through this one: serverless functions open and close connections constantly and the
     pooler is what keeps a small plan from running out.
   - **Direct, port 5432** → `DIRECT_URL`. Migrations and introspection only; a pooled host cannot run
     them. The app never reads it.
3. Nothing else in the database is created by hand. The schema comes from the edition's migrations.

### 2. The environment

`.env.example` in the repo is the list. For the lab edition the ones that matter:

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | the pooled URI above |
| `DIRECT_URL` | the direct URI above |
| `AUTH_SECRET` | `openssl rand -base64 48`; the server refuses to start without it or with fewer than 32 characters |
| `NEXT_PUBLIC_EDITION` | `lab` |
| `NEXT_PUBLIC_PRODUCT_NAME` | the product name, when the owner picks one |
| `STORAGE_DIR` | where notices are written when there is no object store; on a serverless host use the three below instead |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_LAB_BUCKET` | report and notice storage in Supabase Storage (bucket default `lab-reports`) |
| `CRON_SECRET` | bearer token for `/api/cron/reminders`; without it the endpoint refuses to run |
| `EMAIL_WEBHOOK_URL`, `EMAIL_WEBHOOK_TOKEN` | optional; without them the verification link goes to the server log |
| `WA_META_TOKEN`, `WA_META_APP_SECRET`, `WA_META_VERIFY_TOKEN` | optional; Meta's Cloud API for WhatsApp. The clinic's own number (Baileys) needs a long-running Node server, not a serverless host |

### 3. Build and migrate, in this order

```bash
npm ci
NEXT_PUBLIC_EDITION=lab node scripts/edition.mjs prepare lab     # copies the edition's files, writes prisma-lab/schema.prisma
npx prisma generate --schema prisma-lab/schema.prisma            # the client for the lab schema, not the clinic's
npm run db:migrate:lab                                           # prepare + prisma migrate deploy --schema prisma-lab/schema.prisma
NEXT_PUBLIC_EDITION=lab npm run build                            # prebuild runs prepare again, so keep the variable exported
npm run verify                                                   # the clinic edition's full gate
```

`npm run verify` runs the clinic edition's gate end to end — migrations from zero, typecheck, the suites,
the production build, then an HTTP harness against a running app. **The harness is written for the clinic
edition**: past the invoice and cash checks it walks the shelf and the prescriptions, and the lab edition
has no medicines route, so it stops there with a 404. For a lab build the gate is `npx vitest run` in the
lab-prepared tree plus `npm run build`; making the harness edition-aware is queued, and until it exists
`npm run verify` is a clinic command and should be run in a clinic checkout.

`npm run build` runs `prepare` as a prebuild step and it defaults to the **clinic** edition when
`NEXT_PUBLIC_EDITION` is not exported — a clinic build looks almost right and is not the product. Export it
in the build command, not only in the shell.

Seeding: `prisma/seed-lab.mjs` refuses to run with `NODE_ENV=production` unless `ALLOW_DEMO_SEED=1`. Never
set that on a project holding real patients.

### 4. The web app on Vercel

1. Import the repository, framework preset Next.js, build command
   `NEXT_PUBLIC_EDITION=lab npm run build`, install `npm ci`.
2. Add the environment variables from step 2 to Production and Preview. Do not add `DIRECT_URL` to the
   runtime if the platform lets you scope it to the build; it is for migrations.
3. Function limits that decide the shape: duration is 10s on Hobby, 60s on Pro, 900s on Enterprise; the
   unzipped bundle limit is 250 MB; the runtime is Node or Edge, **not Python**. This app fits inside those
   as a request/response web app — it is the print path that does not.

### 5. The print worker (the part Vercel cannot run)

The report renderer is Python: WeasyPrint (Pango/HarfBuzz shaping) plus pikepdf and fontTools for the
glyph-keyed text layer. It exists because the browser's print pipeline and every Node library tested lost
Arabic — visual order, detached harakat, a lam-alef without its alef. There are three honest ways to run it:

1. **A small container** (Fly.io, Railway, or a Hetzner/Railway VM) running `scripts/print-report.mjs` and
   `scripts/pdf/text-layer.py` as a queue consumer: it takes an order id, renders the page the app serves,
   writes the PDF to Supabase Storage, and the app links to it. Cost: a 256 MB shared instance is roughly
   $2–7 a month, a small VM €4–10; the render itself is a second or two per report and a lab prints hundreds
   a day, not thousands a minute.
2. **A Node-side renderer**: possible, but it means either shipping a WASM HarfBuzz pipeline or accepting a
   text layer that is wrong in Arabic — the exact defect this path was built to remove. Not recommended
   while Arabic correctness is the requirement.
3. **A managed PDF service**: cheapest to build, and it takes patient data to a third country. Under the
   permit question above that is the worst option, not the cheapest.

Cloudflare Workers cannot run it either: no filesystem, a CPU-time budget measured in tens of milliseconds
to a few seconds, and a 128 MB memory ceiling — WeasyPrint with embedded fonts and a PDF post-pass does not
fit. Cloudflare is a good place for the web app; it is not a place for this worker.

### 6. The order that works

1. Supabase project, two URIs, region Frankfurt.
2. Migrate from a laptop with `DIRECT_URL` set — never from a serverless function.
3. Deploy the web app with `NEXT_PUBLIC_EDITION=lab` exported at build time.
4. Bring up the print worker, point it at the app's URL and the Storage bucket, print one report, and check
   the PDF's text with `pdftotext` before trusting it.
5. First login with the manager account the migration creates, then create the real users in Settings.

Prices in this section are today's list figures for orientation, not quotes; confirm them at signup.
