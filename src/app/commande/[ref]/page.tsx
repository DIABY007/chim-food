import { notFound } from "next/navigation";
import {
  getIntegrationFlags,
  getOrderByReference,
  markOrderAsPaid,
  processDuePayouts,
} from "@/lib/data";
import { hasYengaPayCredentials, verifyYengaPayPayment } from "@/lib/yengapay";
import { OrderTicketClient } from "@/components/order-ticket-client";

export const dynamic = "force-dynamic";

export default async function OrderStatusPage({
  params,
}: {
  params: Promise<{ ref: string }>;
}) {
  const { ref } = await params;
  const reference = decodeURIComponent(ref);
  await processDuePayouts().catch(() => undefined);

  const fetched = await getOrderByReference(reference);
  let order = fetched.order;
  const restaurant = fetched.restaurant;
  if (!order || !restaurant) {
    notFound();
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

  return (
    <OrderTicketClient
      initialOrder={order}
      restaurant={{
        slug: restaurant.slug,
        name: restaurant.name,
        phone: restaurant.phone,
        maps_url: restaurant.maps_url,
      }}
      flags={flags}
    />
  );
}
