/**
 * Where a payment actually happens.
 *
 * The clinic desk takes cash, a card on its own terminal, a wallet transfer or
 * a bank transfer. Nothing here talks to a gateway: the system records what the
 * desk already collected, which is what a small clinic needs and what keeps it
 * running without a merchant account.
 *
 * The interface exists so that plugging a real gateway later is one new file:
 * implement `PaymentProvider`, register it, and set `PAYMENT_PROVIDER`. The
 * invoice, receipt, reporting and audit code does not change.
 */
import type { PaymentMethod } from '@prisma/client';

export interface ChargeRequest {
  clinicId: string;
  invoiceId: string;
  amountMinor: number;
  method: PaymentMethod;
  reference?: string | null;
  note?: string | null;
  tenderedMinor?: number | null;
}

export type ChargeResult =
  | { ok: true; provider: string; providerRef: string }
  | { ok: false; provider: string; error: string };

export interface PaymentProvider {
  /** Stored on every payment row it records, e.g. "manual-cash". */
  readonly name: string;
  /** True when it talks to an external service and may refuse a charge. */
  readonly integrated: boolean;
  /** Methods this provider can take. */
  readonly methods: readonly PaymentMethod[];
  charge(request: ChargeRequest): Promise<ChargeResult>;
}

/**
 * The desk's own till: cash, the clinic's card terminal, a wallet transfer.
 * It never refuses, because by the time the desk records a payment the money
 * has already changed hands. What it does add is a stable reference and the
 * cash change arithmetic.
 */
export class ManualCashProvider implements PaymentProvider {
  readonly name = 'manual-cash';
  readonly integrated = false;
  readonly methods: readonly PaymentMethod[] = ['CASH', 'CARD', 'WALLET', 'TRANSFER', 'OTHER'];

  async charge(request: ChargeRequest): Promise<ChargeResult> {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return {
      ok: true,
      provider: this.name,
      providerRef: request.reference?.trim() || `manual-${stamp}-${request.invoiceId.slice(-6)}`,
    };
  }
}

const registry = new Map<string, PaymentProvider>();

/** Register a provider so it can be selected by `PAYMENT_PROVIDER`. */
export function registerProvider(provider: PaymentProvider): void {
  registry.set(provider.name, provider);
}

registerProvider(new ManualCashProvider());

export const DEFAULT_PROVIDER = 'manual-cash';

/**
 * The provider for this deployment. Defaults to the manual till; an unknown
 * name is a configuration mistake, so it is logged loudly and the manual
 * provider is used rather than losing the payment.
 */
export function resolveProvider(method: PaymentMethod): PaymentProvider {
  const wanted = (process.env.PAYMENT_PROVIDER || DEFAULT_PROVIDER).trim();
  const provider = registry.get(wanted);
  if (provider && provider.methods.includes(method)) return provider;
  if (provider && !provider.methods.includes(method)) {
    console.warn('[payments] provider does not take this method, using the manual till', { wanted, method });
  } else if (wanted !== DEFAULT_PROVIDER) {
    console.error('[payments] PAYMENT_PROVIDER is not registered, using the manual till', { wanted });
  }
  return registry.get(DEFAULT_PROVIDER)!;
}

/** What the settings screen shows: which providers exist and what they take. */
export function describeProviders(): { name: string; integrated: boolean; methods: readonly string[] }[] {
  return [...registry.values()].map(p => ({
    name: p.name, integrated: p.integrated, methods: p.methods,
  }));
}
