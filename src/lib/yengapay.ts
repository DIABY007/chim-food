import crypto from "crypto";
import type { OrderItemLine, PayoutMethod } from "./types";

const YENGAPAY_BASE_URL = "https://api.yengapay.com/api/v1";

export function hasYengaPayCredentials(): boolean {
  return Boolean(
    process.env.YENGAPAY_ORGANIZATION_ID?.trim() &&
      process.env.YENGAPAY_PROJECT_ID?.trim() &&
      process.env.YENGAPAY_API_KEY?.trim()
  );
}

export function hasYengaPayPayoutCredentials(): boolean {
  return Boolean(
    process.env.YENGAPAY_ORGANIZATION_ID?.trim() &&
      (process.env.YENGAPAY_PAYOUT_PROJECT_ID?.trim() ||
        process.env.YENGAPAY_PROJECT_ID?.trim()) &&
      (process.env.YENGAPAY_PAYOUT_API_KEY?.trim() ||
        process.env.YENGAPAY_API_KEY?.trim())
  );
}

/**
 * Computes net FCFA to send to merchant after YengaPay Payin (2.5%) + Payout (1.5%) fees.
 * If client_fee_fcfa covers part or all of the fees, totalCharged increases while merchant net stays clear.
 */
export function calculateMerchantNetFcfa(
  totalChargedFcfa: number,
  subtotalFcfa: number
): number {
  const afterPayin = Math.round(totalChargedFcfa * 0.975);
  const netBeforePayout = Math.min(afterPayin, subtotalFcfa);
  const netAfterPayout = Math.floor(netBeforePayout / 1.015);
  return Math.max(100, netAfterPayout);
}

export interface CreatePaymentIntentInput {
  amountFcfa: number;
  reference: string;
  items: OrderItemLine[];
  originUrl: string;
}

export interface CreatePaymentIntentResult {
  intentId: string;
  checkoutUrl: string;
  raw?: unknown;
}

export async function createYengaPayIntent(
  input: CreatePaymentIntentInput
): Promise<CreatePaymentIntentResult> {
  const orgId = process.env.YENGAPAY_ORGANIZATION_ID?.trim();
  const projectId = process.env.YENGAPAY_PROJECT_ID?.trim();
  const apiKey = process.env.YENGAPAY_API_KEY?.trim();

  if (!orgId || !projectId || !apiKey) {
    throw new Error("YENGAPAY_NOT_CONFIGURED");
  }

  const endpoint = `${YENGAPAY_BASE_URL}/groups/${encodeURIComponent(
    orgId
  )}/payment-intent/${encodeURIComponent(projectId)}`;

  const payload = {
    paymentAmount: input.amountFcfa,
    reference: input.reference,
    articles: input.items.map((item) => ({
      title: `${item.qty}x ${item.name}`,
      description: `Commande Chim Food (${item.unit_price_fcfa} FCFA)`,
      pictures: [`${input.originUrl}/images/shawarma-${item.slug}.jpg`],
      price: item.line_total_fcfa,
    })),
  };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      `YengaPay payment-intent error (${res.status}): ${JSON.stringify(data)}`
    );
  }

  const intentId = String(data.id ?? "");
  const checkoutUrl = String(data.checkoutPageUrlWithPaymentToken ?? "");

  if (!intentId || !checkoutUrl) {
    throw new Error("YengaPay returned incomplete payment-intent payload");
  }

  return { intentId, checkoutUrl, raw: data };
}

export interface VerifiedPaymentStatus {
  isPaid: boolean;
  status: string;
  transId: string | null;
  operator: string | null;
  paymentAmount: number | null;
}

export async function verifyYengaPayPayment(
  idOrReference: string
): Promise<VerifiedPaymentStatus> {
  const orgId = process.env.YENGAPAY_ORGANIZATION_ID?.trim();
  const projectId = process.env.YENGAPAY_PROJECT_ID?.trim();
  const apiKey = process.env.YENGAPAY_API_KEY?.trim();

  if (!orgId || !projectId || !apiKey) {
    throw new Error("YENGAPAY_NOT_CONFIGURED");
  }

  const headers = { "x-api-key": apiKey };
  const paymentUrl = `${YENGAPAY_BASE_URL}/groups/${encodeURIComponent(
    orgId
  )}/merchant-payment/project/${encodeURIComponent(
    projectId
  )}/payment/${encodeURIComponent(idOrReference)}`;

  let res = await fetch(paymentUrl, { headers, cache: "no-store" });
  if (!res.ok) {
    const intentUrl = `${YENGAPAY_BASE_URL}/groups/${encodeURIComponent(
      orgId
    )}/payment-intent/project/${encodeURIComponent(
      projectId
    )}/intent/${encodeURIComponent(idOrReference)}`;
    res = await fetch(intentUrl, { headers, cache: "no-store" });
  }

  if (!res.ok) {
    return {
      isPaid: false,
      status: "PENDING",
      transId: null,
      operator: null,
      paymentAmount: null,
    };
  }

  const data = await res.json().catch(() => ({}));
  const status = String(
    data.paymentStatus ?? data.transactionStatus ?? data.status ?? "PENDING"
  ).toUpperCase();

  return {
    isPaid: status === "DONE" || status === "SUCCESS",
    status,
    transId: data.transId ? String(data.transId) : null,
    operator: data.paymentSource ? String(data.paymentSource) : null,
    paymentAmount:
      typeof data.paymentAmount === "number" ? data.paymentAmount : null,
  };
}

export interface CreatePayoutInput {
  amountFcfa: number;
  paymentMethod: PayoutMethod;
  destNumber: string;
  destName: string;
  description: string;
}

export interface CreatePayoutResult {
  payoutId: string;
  feesFcfa: number;
  status: "PENDING" | "SUCCESS" | "FAILED";
}

export async function createYengaPayPayout(
  input: CreatePayoutInput
): Promise<CreatePayoutResult> {
  const orgId = process.env.YENGAPAY_ORGANIZATION_ID?.trim();
  const projectId =
    process.env.YENGAPAY_PAYOUT_PROJECT_ID?.trim() ||
    process.env.YENGAPAY_PROJECT_ID?.trim();
  const apiKey =
    process.env.YENGAPAY_PAYOUT_API_KEY?.trim() ||
    process.env.YENGAPAY_API_KEY?.trim();

  if (!orgId || !projectId || !apiKey) {
    throw new Error("YENGAPAY_PAYOUT_NOT_CONFIGURED");
  }

  const endpoint = `${YENGAPAY_BASE_URL}/groups/${encodeURIComponent(
    orgId
  )}/project/${encodeURIComponent(projectId)}/payout`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      paymentMethod: input.paymentMethod,
      amount: input.amountFcfa,
      destNumber: input.destNumber,
      destName: input.destName,
      description: input.description,
    }),
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      `YengaPay payout error (${res.status}): ${JSON.stringify(data)}`
    );
  }

  const rawStatus = String(data.status ?? "PENDING").toUpperCase();
  const status: "PENDING" | "SUCCESS" | "FAILED" =
    rawStatus === "SUCCESS" || rawStatus === "DONE"
      ? "SUCCESS"
      : rawStatus === "FAILED"
        ? "FAILED"
        : "PENDING";

  return {
    payoutId: String(data.id ?? ""),
    feesFcfa: typeof data.fees === "number" ? data.fees : Math.ceil(input.amountFcfa * 0.015),
    status,
  };
}

export function verifyYengaPayWebhookSignature(
  rawBody: string,
  parsedBody: unknown,
  receivedHash: string | null,
  secret: string | undefined
): boolean {
  if (!secret || !receivedHash) return false;
  const cleanReceived = receivedHash.trim().toLowerCase();

  const candidates = [rawBody];
  if (parsedBody && typeof parsedBody === "object") {
    candidates.push(JSON.stringify(parsedBody));
  }

  for (const candidate of candidates) {
    const computed = crypto
      .createHmac("sha256", secret)
      .update(candidate)
      .digest("hex")
      .toLowerCase();

    if (
      computed.length === cleanReceived.length &&
      crypto.timingSafeEqual(
        Buffer.from(computed, "utf8"),
        Buffer.from(cleanReceived, "utf8")
      )
    ) {
      return true;
    }
  }

  return false;
}
