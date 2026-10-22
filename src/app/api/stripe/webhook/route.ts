import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { getStripe } from '@/lib/stripe';

/**
 * Stripe webhook — keeps the clinic's plan in sync with reality.
 * Verify the signature with STRIPE_WEBHOOK_SECRET in production.
 */
export async function POST(req: NextRequest) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return new Response('not configured', { status: 503 });

  const payload = await req.text();
  const sig = req.headers.get('stripe-signature');
  let event: any;
  try {
    event = stripe.webhooks.constructEvent(payload, sig!, secret);
  } catch {
    return new Response('invalid signature', { status: 400 });
  }

  const clinicId = event.data?.object?.metadata?.clinicId;
  if (!clinicId) return Response.json({ received: true });

  switch (event.type) {
    case 'checkout.session.completed': {
      const plan = event.data.object.metadata?.plan ?? 'PRO';
      await prisma.clinic.update({
        where: { id: clinicId },
        data: {
          plan,
          subscriptionStatus: 'ACTIVE',
          stripeSubscriptionId: event.data.object.subscription ?? undefined,
        },
      });
      break;
    }
    case 'customer.subscription.deleted': {
      await prisma.clinic.update({
        where: { id: clinicId },
        data: { plan: 'FREE', subscriptionStatus: 'CANCELED', stripeSubscriptionId: null },
      });
      break;
    }
    case 'invoice.payment_failed': {
      await prisma.clinic.update({
        where: { id: clinicId }, data: { subscriptionStatus: 'PAST_DUE' },
      });
      break;
    }
  }
  return Response.json({ received: true });
}
