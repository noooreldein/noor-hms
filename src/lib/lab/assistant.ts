/**
 * The patient assistant: it talks to a patient from that patient's own records, and never from anyone
 * else's.
 *
 * The owner asked for «شات بوت ai يكلم العملاء … مركزي يعني مش خارجي بapi» — an assistant that converses,
 * inside the platform, that also keeps tasks (his own example was the notice when a test is added to a
 * patient's account). The task half is `notices.ts` and is not repeated here.
 *
 * Four layers, and only the last one can be absent:
 *
 * 1. **Grounding** — the facts an answer may use, read from the signed-in patient's own rows and nothing
 *    else: their orders and whether each is released, their bill and its balance, their next appointments,
 *    the lab's contact. No value, no range, no interpretation of a value, and no other patient's row: every
 *    query here is scoped by `patientUserId`, and a test breaks that scope once to prove it notices.
 * 2. **Intent** — what the patient is asking for, matched deterministically on words, so the same question
 *    gets the same answer and a test can hold it. Booking is an intent that points at the booking page; the
 *    assistant does not book.
 * 3. **Refusals** — anything clinical gets a fixed sentence, before any model is consulted: the result is
 *    on the report, the report is with the lab, ask your doctor. A model's opinion about a value is exactly
 *    what the owner banned (`docs/LAB.md`, «لا رأي للنظام في القيمة»), so the refusal is a constant in the
 *    code and it does not vary.
 * 4. **Conversation** — an adapter, `AssistantModel`, that a model provider can be plugged into. None is
 *    chosen and none is configured here: `configuredModel()` returns null, and the assistant answers from
 *    the deterministic path, which is what the system says when no model is configured. Choosing the
 *    provider is the owner's call — «مش خارجي بapi» can mean an in-platform model or no external API at
 *    all, and those are different builds and different money.
 */
import { patientOrders, patientLabInvoices } from './patient-portal';
import { prisma } from '@/lib/db';
import { isoToDdMmYyyy } from '@/lib/format';

export type Topic =
  | 'ORDER_STATUS'
  | 'BALANCE'
  | 'APPOINTMENTS'
  | 'PREPARATION'
  | 'VISIT'
  | 'RESULT_MEANING'
  | 'OTHER_PATIENT'
  | 'UNKNOWN';

export const RESULT_MEANING_REPLY =
  'تفسير النتيجة مسؤولية الطبيب الذي طلب التحليل أو المعمل. النظام ينقل الرقم كما أفرجه المعمل، ولا يبدي رأياً فيه.';
export const OTHER_PATIENT_REPLY =
  'لا يمكنني فتح بيانات مريض آخر. اسأل عن طلباتك وتحاليلك وفواتيرك.';
export const UNKNOWN_REPLY =
  'لم أفهم السؤال. أستطيع المساعدة في: حالة الطلب، والحساب، والمواعيد، والتحضير للتحليل. ورقم المعمل في صفحة التواصل.';

const STATUS_WORDS: Record<string, string> = {
  ORDERED: 'مسجل عند المعمل ولم تُسحب العينة بعد',
  COLLECTED: 'العينة مسحوبة والطلب في المعمل',
  IN_LAB: 'الطلب في المعمل الآن',
  AUTHORISED: 'معتمد من المعمل وبانتظار الإفراج',
  RELEASED: 'أُفرج عنه والتقرير جاهز',
  CANCELLED: 'ملغى',
};

/** Which of the fixed topics a question is about. Keywords, not a model: the system does not decide. */
export function topicOf(question: string): Topic {
  const q = question.toLowerCase();
  const has = (...words: string[]) => words.some(w => q.includes(w));
  // The keywords are the nouns both registers share. A patient types in his own dialect and still says
  // «طلب» and «فاتورة»; matching on the shared noun keeps the answer the same for both without the screen
  // ever printing a colloquial word (one register, docs/LAB.md).
  if (has('مريض آخر', 'مريض تاني', 'بيانات مريض', 'another patient')) return 'OTHER_PATIENT';
  if (has('معنى', 'تفسير', 'طبيعي', 'مرتفع', 'منخفض', 'خطير', 'أعرف نتيجة')) return 'RESULT_MEANING';
  if (has('طلب', 'طلبات', 'order')) return 'ORDER_STATUS';
  if (has('حساب', 'فاتورة', 'فواتير', 'متبقي', 'دفعت', 'balance', 'invoice')) return 'BALANCE';
  if (has('موعد', 'مواعيد', 'حجز', 'appointment')) return 'APPOINTMENTS';
  if (has('تحضير', 'صيام', 'قبل التحليل', 'prepar')) return 'PREPARATION';
  if (has('عنوان', 'المعمل', 'مواعيد العمل', 'تليفون', 'رقم', 'visit')) return 'VISIT';
  return 'UNKNOWN';
}

/**
 * The date the way the rest of the product writes it: dd/mm/yyyy in Latin digits, the same shapes as the
 * printed report. A patient comparing the answer on their phone with the paper in their hand should not
 * have to translate between two numeral systems.
 */
const fmtDate = (d: Date) => isoToDdMmYyyy(d.toISOString());

/** The answer, built from rows the caller is already allowed to see. */
export async function patientAssistant(patientUserId: string, question: string): Promise<{ topic: Topic; answer: string }> {
  const topic = topicOf(question);
  if (topic === 'RESULT_MEANING') return { topic, answer: RESULT_MEANING_REPLY };
  if (topic === 'OTHER_PATIENT') return { topic, answer: OTHER_PATIENT_REPLY };
  if (topic === 'UNKNOWN') return { topic, answer: UNKNOWN_REPLY };

  if (topic === 'ORDER_STATUS') {
    const orders = await patientOrders(patientUserId);
    if (!orders.length) return { topic, answer: 'لا توجد طلبات مسجلة على حسابك. اطلب من الاستقبال تسجيلها على رقم ملفك.' };
    const latest = orders[0];
    const state = STATUS_WORDS[latest.status] ?? latest.status;
    return {
      topic,
      answer: `آخر طلب رقم ${latest.reportNo ?? '—'} بتاريخ ${fmtDate(latest.orderedAt)}: ${state}.`
        + (latest.released ? ' يمكنك عرض التقرير من صفحة التحاليل.' : ' التقرير لم يُفرج عنه بعد، وسيظهر في صفحة التحاليل عند الإفراج.'),
    };
  }

  if (topic === 'BALANCE') {
    const invoices = await patientLabInvoices(patientUserId);
    const open = invoices.filter(i => (i.balanceMinor ?? 0) > 0);
    if (!invoices.length) return { topic, answer: 'لا توجد فواتير على حسابك.' };
    if (!open.length) return { topic, answer: 'كل فواتيرك مسددة، ولا يوجد متبقٍ عليك.' };
    const total = open.reduce((s, i) => s + (i.balanceMinor ?? 0), 0);
    return { topic, answer: `المتبقي عليك ${(total / 100).toFixed(2)} جنيه في ${open.length} فاتورة. التفاصيل في صفحة الفواتير.` };
  }

  if (topic === 'APPOINTMENTS') {
    const rows = await prisma.appointment.findMany({
      where: { patient: { patientUserId }, deletedAt: null, date: { gte: new Date() } },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
      take: 3,
      select: { date: true, doctor: { select: { name: true } } },
    });
    if (!rows.length) return { topic, answer: 'لا توجد مواعيد قادمة على حسابك.' };
    return { topic, answer: `أقرب ${rows.length === 1 ? 'موعد' : 'مواعيد'}: ` + rows.map(r => `${fmtDate(r.date)} مع ${r.doctor.name}`).join('، ') + '.' };
  }

  if (topic === 'PREPARATION') {
    return { topic, answer: 'الصيام وطريقة التحضير تختلفان من تحليل إلى آخر، والمعمل هو الذي يحددهما لكل تحليل. اسأل الاستقبال عن اسم التحليل قبل الحضور.' };
  }

  // VISIT
  const clinic = await prisma.clinic.findFirst({ select: { name: true, address: true, phone: true } });
  return {
    topic,
    answer: [clinic?.name, clinic?.address, clinic?.phone].filter(Boolean).join(' · ') || 'بيانات المعمل في صفحة التواصل.',
  };
}

/** What a model would be given: the patient's own facts, and the rules it may not break. */
export interface AssistantPrompt {
  question: string;
  grounding: string;
  rules: string;
}

/**
 * The conversational layer, behind an interface.
 *
 * Nothing here picks a provider or holds a key. An adapter is registered by whoever deploys a model, and
 * until one is, the assistant answers deterministically and says nothing it cannot ground.
 */
export interface AssistantModel {
  name: string;
  reply(prompt: AssistantPrompt): Promise<string>;
}

const ADAPTERS: Record<string, () => AssistantModel | null> = {};

/** Register an adapter under a provider name. Nothing registers one today, and that is deliberate. */
export function registerAssistantModel(provider: string, factory: () => AssistantModel | null): void {
  ADAPTERS[provider] = factory;
}

/**
 * The model this deployment configured, or null.
 *
 * It reads `ASSISTANT_PROVIDER` and looks for an adapter registered under that name. No provider is
 * chosen, so no adapter is registered, so this returns null and the deterministic path answers. That is
 * the honest state: the conversational layer exists, the model does not.
 */
export function configuredModel(provider = process.env.ASSISTANT_PROVIDER ?? ''): AssistantModel | null {
  if (!provider) return null;
  const factory = ADAPTERS[provider];
  return factory ? factory() : null;
}

export const ASSISTANT_RULES = [
  'Answer only from the facts given. If the facts do not answer the question, say you do not know and point at the lab.',
  'Never state or interpret a clinical value, a range, or whether a result is normal, high or low.',
  'Never mention another patient, and never invent an order, an amount or a date.',
  'Never promise to book, send or cancel anything: a person does that.',
].join(' ');

/** The facts an answer may use: the signed-in patient's own rows, and the lab's contact. */
export async function buildGrounding(patientUserId: string): Promise<string> {
  const [orders, invoices, appointments, clinic] = await Promise.all([
    patientOrders(patientUserId),
    patientLabInvoices(patientUserId),
    prisma.appointment.findMany({
      where: { patient: { patientUserId }, deletedAt: null, date: { gte: new Date() } },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
      take: 3,
      select: { date: true, doctor: { select: { name: true } } },
    }),
    prisma.clinic.findFirst({ select: { name: true, address: true, phone: true } }),
  ]);

  const lines: string[] = [];
  if (clinic) lines.push(`المعمل: ${[clinic.name, clinic.address, clinic.phone].filter(Boolean).join(' · ')}`);
  if (!orders.length) lines.push('طلبات التحاليل: لا يوجد');
  for (const o of orders.slice(0, 5)) {
    lines.push(`طلب رقم ${o.reportNo ?? '—'} بتاريخ ${fmtDate(o.orderedAt)}: ${STATUS_WORDS[o.status] ?? o.status}`
      + `، ${o.released ? 'التقرير مُفرج عنه' : 'التقرير لم يُفرج عنه بعد'}، التحاليل: ${o.tests.join('، ')}`);
  }
  const open = invoices.filter(i => (i.balanceMinor ?? 0) > 0);
  if (!invoices.length) lines.push('الفواتير: لا يوجد');
  else if (!open.length) lines.push('الفواتير: كلها مسددة');
  else lines.push(`الفواتير: ${open.length} فاتورة بمتبقي ${(open.reduce((s, i) => s + (i.balanceMinor ?? 0), 0) / 100).toFixed(2)} جنيه`);
  if (appointments.length) {
    lines.push('المواعيد القادمة: ' + appointments.map(a => `${fmtDate(a.date)} مع ${a.doctor.name}`).join('، '));
  }
  return lines.join('\n');
}

/**
 * One answer.
 *
 * Order of decision, and it matters: a clinical question and another patient's data are refused before a
 * model is ever consulted, so no provider can answer them differently. Then the exact topics, which the
 * system answers itself. Only what is left goes to the model, if there is one.
 */
export async function assistantReply(input: {
  patientUserId: string;
  question: string;
  model?: AssistantModel | null;
}): Promise<{ topic: Topic; answer: string; by: 'rule' | 'model' | 'fallback' }> {
  const topic = topicOf(input.question);
  if (topic === 'RESULT_MEANING') return { topic, answer: RESULT_MEANING_REPLY, by: 'rule' };
  if (topic === 'OTHER_PATIENT') return { topic, answer: OTHER_PATIENT_REPLY, by: 'rule' };
  if (topic !== 'UNKNOWN') {
    const exact = await patientAssistant(input.patientUserId, input.question);
    return { ...exact, by: 'rule' };
  }
  const model = input.model ?? configuredModel();
  if (!model) return { topic, answer: UNKNOWN_REPLY, by: 'fallback' };
  const grounding = await buildGrounding(input.patientUserId);
  const answer = await model.reply({ question: input.question, grounding, rules: ASSISTANT_RULES });
  return { topic, answer, by: 'model' };
}
