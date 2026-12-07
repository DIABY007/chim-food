import { NextResponse } from "next/server";
import { z } from "zod";
import {
  attachIntentToOrder,
  createOrderRecord,
  getRestaurantWithMenu,
  isDemoModeEnabled,
} from "@/lib/data";
import type { OrderItemLine } from "@/lib/types";
import {
  createYengaPayIntent,
  hasYengaPayCredentials,
} from "@/lib/yengapay";
import { normalizeBurkinaPhone } from "@/lib/whatsapp";

const CreateOrderSchema = z.object({
  restaurantSlug: z.string().min(1).default("chim-food"),
  customerName: z.string().trim().min(2, "Indiquez votre prénom ou nom.").max(80),
  customerPhone: z
    .string()
    .trim()
    .min(8, "Numéro WhatsApp / téléphone invalide.")
    .max(20),
  pickupEta: z.enum(["Dans ~15 min", "Dans 30 min", "Dans 45 min"]),
  notes: z.string().trim().max(240).optional(),
  items: z
    .array(
      z.object({
        itemId: z.string().min(1),
        qty: z.number().int().min(1).max(20),
      })
    )
    .min(1, "Sélectionnez au moins un shawarma."),
});

export async function POST(req: Request) {
  try {
    const rawBody = await req.json();
    const parsed = CreateOrderSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Données de commande invalides.",
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const { restaurant, menuItems } = await getRestaurantWithMenu(
      input.restaurantSlug
    );
    if (!restaurant) {
      return NextResponse.json(
        { error: "Restaurant introuvable." },
        { status: 404 }
      );
    }

    if (!restaurant.is_open) {
      return NextResponse.json(
        {
          error:
            "Chim Food est actuellement fermé. Les commandes reprendront à l'ouverture.",
        },
        { status: 409 }
      );
    }

    const menuMap = new Map(menuItems.map((m) => [m.id, m]));
    const orderLines: OrderItemLine[] = [];
    let subtotalFcfa = 0;

    for (const line of input.items) {
      const menuItem = menuMap.get(line.itemId);
      if (!menuItem) {
        return NextResponse.json(
          { error: "Un article sélectionné n'existe plus au menu." },
          { status: 400 }
        );
      }
      if (!menuItem.is_available) {
        return NextResponse.json(
          {
            error: `${menuItem.name} vient de passer en rupture de stock.`,
          },
          { status: 409 }
        );
      }
      const lineTotal = menuItem.price_fcfa * line.qty;
      subtotalFcfa += lineTotal;
      orderLines.push({
        id: menuItem.id,
        slug: menuItem.slug,
        name: menuItem.name,
        qty: line.qty,
        unit_price_fcfa: menuItem.price_fcfa,
        line_total_fcfa: lineTotal,
      });
    }

    const feeFcfa = restaurant.client_fee_fcfa;
    const totalFcfa = subtotalFcfa + feeFcfa;
    const yengaLive = hasYengaPayCredentials();
    const demoMode = isDemoModeEnabled();

    if (!yengaLive && !demoMode) {
      return NextResponse.json(
        {
          error:
            "Passerelle YengaPay non configurée. Ajoutez vos clés dans les variables d'environnement.",
        },
        { status: 503 }
      );
    }

    const { order } = await createOrderRecord({
      restaurant,
      customerName: input.customerName,
      customerPhone: normalizeBurkinaPhone(input.customerPhone),
      pickupEta: input.pickupEta,
      notes: input.notes?.trim() ? input.notes.trim() : null,
      items: orderLines,
      subtotalFcfa,
      feeFcfa,
      totalFcfa,
      isDemo: !yengaLive,
    });

    if (yengaLive) {
      const originUrl =
        process.env.NEXT_PUBLIC_APP_URL?.trim() ||
        new URL(req.url).origin;

      const intent = await createYengaPayIntent({
        amountFcfa: totalFcfa,
        reference: order.reference,
        items: orderLines,
        originUrl,
      });

      await attachIntentToOrder(order.id, intent.intentId);

      return NextResponse.json({
        reference: order.reference,
        orderNumber: order.order_number,
        checkoutUrl: intent.checkoutUrl,
        mode: "live",
      });
    }

    return NextResponse.json({
      reference: order.reference,
      orderNumber: order.order_number,
      checkoutUrl: `/commande/${encodeURIComponent(order.reference)}?demo=1`,
      mode: "demo",
    });
  } catch (err) {
    console.error("POST /api/orders failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Impossible d'initier le paiement pour le moment.",
      },
      { status: 500 }
    );
  }
}
