import { NextResponse } from "next/server";
import { markOrderAsPaid, updatePayoutWebhookStatus } from "@/lib/data";
import { verifyYengaPayWebhookSignature } from "@/lib/yengapay";

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const secret = process.env.YENGAPAY_WEBHOOK_SECRET?.trim();
    const receivedHash = req.headers.get("x-webhook-hash");
    const valid = verifyYengaPayWebhookSignature(
      rawBody,
      payload,
      receivedHash,
      secret
    );

    if (!valid) {
      return NextResponse.json(
        { error: "Invalid webhook signature" },
        { status: 401 }
      );
    }

    const eventHeader = (req.headers.get("x-yengapay-event") ?? "").toLowerCase();

    if (
      eventHeader === "payment.success" ||
      String(payload.paymentStatus ?? "").toUpperCase() === "DONE"
    ) {
      const reference = String(payload.reference ?? "");
      if (!reference) {
        return NextResponse.json(
          { error: "Missing payment reference" },
          { status: 400 }
        );
      }

      await markOrderAsPaid({
        reference,
        transId: payload.transId ? String(payload.transId) : null,
        operator: payload.paymentSource ? String(payload.paymentSource) : null,
      });

      return NextResponse.json({ received: true, event: "payment.success" });
    }

    if (eventHeader === "payout.success" || eventHeader === "payout.failed") {
      const payoutId = String(payload.id ?? "");
      const status =
        eventHeader === "payout.success" ||
        String(payload.status ?? "").toUpperCase() === "SUCCESS"
          ? "SUCCESS"
          : "FAILED";

      if (payoutId) {
        await updatePayoutWebhookStatus({
          yengapayPayoutId: payoutId,
          status,
          errorMessage: payload.errorMessage
            ? String(payload.errorMessage)
            : null,
        });
      }

      return NextResponse.json({ received: true, event: eventHeader });
    }

    return NextResponse.json({ received: true, ignored: true });
  } catch (err) {
    console.error("YengaPay webhook error:", err);
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 }
    );
  }
}
