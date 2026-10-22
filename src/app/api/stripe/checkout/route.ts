import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad } from '@/lib/api';
import { getStripe, PRICE_IDS } from '@/lib/stripe';

/** Creates a Stripe Checkout session for plan upgrades. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  const stripe = getStripe();
  if (!stripe) return bad('الدفع غير مفعل بعد — أضف مفاتيح Stripe', 503);

  const { plan } = await req.json().catch(() => ({}));
  const priceId = PRICE_IDS[plan];
  if (!priceId) return bad('هذه الباقة غير مهيأة للدفع بعد', 503);

  const clinic = await prisma.clinic.findUnique({ where: { id: session.clinicId! } });
  if (!clinic) return bad('العيادة غير موجودة', 404);

  let customerId = clinic.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: session.email, metadata: { clinicId: clinic.id },
    });
    customerId = customer.id;
    await prisma.clinic.update({ where: { id: clinic.id }, data: { stripeCustomerId: customerId } });
  }

  const origin = process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin;
  const sessionUrl = await stripe.checkout.sessions.create({
    customer: customerId,
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${origin}/dashboard/settings?billing=success`,
    cancel_url: `${origin}/dashboard/settings?billing=cancelled`,
    metadata: { clinicId: clinic.id, plan },
  });

  return Response.json({ url: sessionUrl.url });
}
