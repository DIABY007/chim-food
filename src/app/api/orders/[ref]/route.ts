import { NextResponse } from "next/server";
import {
  forceMarkDemoOrderFastPayout,
  getIntegrationFlags,
  getOrderByReference,
  isDemoModeEnabled,
  markOrderAsPaid,
  processDuePayouts,
} from "@/lib/data";
import {
  hasYengaPayCredentials,
  verifyYengaPayPayment,
} from "@/lib/yengapay";

export async function GET(
  _req: Request,
  context: { params: Promise<{ ref: string }> }
) {
  try {
    const { ref } = await context.params;
    const reference = decodeURIComponent(ref);
    await processDuePayouts().catch(() => undefined);

    const fetched = await getOrderByReference(reference);
    let order = fetched.order;
    const restaurant = fetched.restaurant;
    if (!order || !restaurant) {
      return NextResponse.json(
        { error: "Commande introuvable." },
        { status: 404 }
      );
    }

    if (
      order.payment_status === "PENDING" &&
      !order.is_demo &&
      hasYengaPayCredentials()
    ) {
      const checkId = order.yengapay_intent_id || order.reference;
      const verified = await verifyYengaPayPayment(checkId).catch(() => null);
      if (verified?.isPaid) {
        const res = await markOrderAsPaid({
          reference: order.reference,
          transId: verified.transId,
          operator: verified.operator,
        });
        if (res.order) order = res.order;
      }
    }

    const flags = await getIntegrationFlags();
    return NextResponse.json({
      order,
      restaurant: {
        slug: restaurant.slug,
        name: restaurant.name,
        phone: restaurant.phone,
        maps_url: restaurant.maps_url,
      },
      flags,
    });
  } catch (err) {
    console.error("GET /api/orders/[ref] error:", err);
    return NextResponse.json(
      { error: "Erreur lors de la lecture de la commande." },
      { status: 500 }
    );
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ ref: string }> }
) {
  try {
    if (!isDemoModeEnabled()) {
      return NextResponse.json(
        { error: "Action démo désactivée en production." },
        { status: 403 }
      );
    }

    const { ref } = await context.params;
    const reference = decodeURIComponent(ref);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");

    const { order } = await getOrderByReference(reference);
    if (!order) {
      return NextResponse.json(
        { error: "Commande introuvable." },
        { status: 404 }
      );
    }
    if (!order.is_demo) {
      return NextResponse.json(
        { error: "Simulation refusée sur une commande réelle." },
        { status: 403 }
      );
    }

    if (action === "confirm_demo_payment") {
      const operator = String(body.operator ?? "OrangeMoneyDemo");
      const res = await markOrderAsPaid({
        reference,
        transId: `DEMO-YP-${Date.now().toString().slice(-6)}`,
        operator,
        isDemo: true,
      });
      return NextResponse.json({ order: res.order, newlyPaid: res.newlyPaid });
    }

    if (action === "fast_forward_payout") {
      const updated = await forceMarkDemoOrderFastPayout(reference);
      return NextResponse.json({ order: updated });
    }

    return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
  } catch (err) {
    console.error("POST /api/orders/[ref] error:", err);
    return NextResponse.json(
      { error: "Erreur lors de la simulation démo." },
      { status: 500 }
    );
  }
}
