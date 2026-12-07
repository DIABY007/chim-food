import crypto from "crypto";
import { getSupabaseAdmin, isMissingTableError } from "./supabase/admin";
import type {
  IntegrationFlags,
  MenuItem,
  Order,
  OrderItemLine,
  PayoutMethod,
  PayoutRecord,
  Restaurant,
} from "./types";
import {
  calculateMerchantNetFcfa,
  createYengaPayPayout,
  hasYengaPayCredentials,
  hasYengaPayPayoutCredentials,
} from "./yengapay";
import { hasWhatsAppCredentials, sendOrderPaidWhatsApp } from "./whatsapp";

interface DemoStoreState {
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  orders: Order[];
  payouts: PayoutRecord[];
  otpChallenges: Map<string, { codeHash: string; expiresAt: number; attempts: number }>;
  seq: number;
}

const DEFAULT_RESTAURANT_ID = "00000000-0000-4000-8000-000000000001";

function createInitialDemoStore(): DemoStoreState {
  const restaurant: Restaurant = {
    id: DEFAULT_RESTAURANT_ID,
    slug: "chim-food",
    name: "Chim Food",
    tagline: "Chaud de la broche. Commandez avant de passer.",
    phone: "+22670000000",
    whatsapp_number: "+22670000000",
    maps_url: "https://maps.google.com/?q=Bobo-Dioulasso",
    is_open: true,
    client_fee_fcfa: 0,
    payout_method: "ORANGE_MONEY",
    payout_phone: "+22670000000",
  };

  const menuItems: MenuItem[] = [
    {
      id: "10000000-0000-4000-8000-000000000001",
      restaurant_id: DEFAULT_RESTAURANT_ID,
      slug: "normal",
      name: "Shawarma Normal",
      description:
        "Pain grillé, poulet mariné à la broche, crudités fraîches, sauce ail & harissa maison.",
      price_fcfa: 1000,
      image_url: "/images/shawarma-normal.jpg",
      badge: null,
      is_available: true,
      sort_order: 1,
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      restaurant_id: DEFAULT_RESTAURANT_ID,
      slug: "moyen",
      name: "Shawarma Moyen",
      description:
        "Double garniture viande & poulet, frites croustillantes intégrées, double sauce signature.",
      price_fcfa: 1500,
      image_url: "/images/shawarma-moyen.jpg",
      badge: "Le plus prisé",
      is_available: true,
      sort_order: 2,
    },
    {
      id: "10000000-0000-4000-8000-000000000003",
      restaurant_id: DEFAULT_RESTAURANT_ID,
      slug: "special",
      name: "Shawarma Spécial",
      description:
        "Format XXL double viande, cheddar fondant, frites dorées et piment rôti à part.",
      price_fcfa: 2000,
      image_url: "/images/shawarma-special.jpg",
      badge: "XXL Grill",
      is_available: true,
      sort_order: 3,
    },
  ];

  return {
    restaurants: [restaurant],
    menuItems,
    orders: [],
    payouts: [],
    otpChallenges: new Map(),
    seq: 101,
  };
}

declare global {
  var __chimDemoStore: DemoStoreState | undefined;
}

function getDemoStore(): DemoStoreState {
  if (!globalThis.__chimDemoStore) {
    globalThis.__chimDemoStore = createInitialDemoStore();
  }
  return globalThis.__chimDemoStore;
}

export function isDemoModeEnabled(): boolean {
  const flag = process.env.CHIM_DEMO_MODE?.trim().toLowerCase();
  if (flag === "false") return false;
  return !hasYengaPayCredentials() || flag === "true";
}

export async function getIntegrationFlags(): Promise<IntegrationFlags> {
  const sb = getSupabaseAdmin();
  let supabaseSchemaReady = false;
  if (sb) {
    const { error } = await sb.from("restaurants").select("id").limit(1);
    supabaseSchemaReady = !error || !isMissingTableError(error);
  }

  return {
    supabaseSchemaReady,
    yengapayLive: hasYengaPayCredentials(),
    whatsappLive: hasWhatsAppCredentials(),
    demoMode: isDemoModeEnabled(),
  };
}

export async function getRestaurantWithMenu(slug = "chim-food"): Promise<{
  restaurant: Restaurant | null;
  menuItems: MenuItem[];
  usingFallbackDb: boolean;
}> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data: restaurant, error } = await sb
      .from("restaurants")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();

    if (!error) {
      if (!restaurant) {
        return { restaurant: null, menuItems: [], usingFallbackDb: false };
      }
      const { data: items } = await sb
        .from("menu_items")
        .select("*")
        .eq("restaurant_id", restaurant.id)
        .order("sort_order", { ascending: true });

      return {
        restaurant: restaurant as Restaurant,
        menuItems: (items ?? []) as MenuItem[],
        usingFallbackDb: false,
      };
    }

    if (!isMissingTableError(error)) {
      throw error;
    }
  }

  const demo = getDemoStore();
  const restaurant = demo.restaurants.find((r) => r.slug === slug) ?? null;
  const menuItems = restaurant
    ? demo.menuItems
        .filter((m) => m.restaurant_id === restaurant.id)
        .sort((a, b) => a.sort_order - b.sort_order)
    : [];

  return { restaurant, menuItems, usingFallbackDb: true };
}

export async function createOrderRecord(params: {
  restaurant: Restaurant;
  customerName: string;
  customerPhone: string;
  pickupEta: string;
  notes: string | null;
  items: OrderItemLine[];
  subtotalFcfa: number;
  feeFcfa: number;
  totalFcfa: number;
  isDemo: boolean;
}): Promise<{ order: Order; usingFallbackDb: boolean }> {
  const reference = `CHIM-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString("hex")
    .toUpperCase()}`;
  const merchantNetFcfa = calculateMerchantNetFcfa(
    params.totalFcfa,
    params.subtotalFcfa
  );

  const sb = getSupabaseAdmin();
  if (sb) {
    const { data: seqNum, error: seqErr } = await sb.rpc("next_chim_order_number");
    if (!seqErr && seqNum) {
      const { data: created, error: insertErr } = await sb
        .from("orders")
        .insert({
          reference,
          order_number: String(seqNum),
          restaurant_id: params.restaurant.id,
          customer_name: params.customerName,
          customer_phone: params.customerPhone,
          pickup_eta: params.pickupEta,
          items_json: params.items,
          notes: params.notes,
          subtotal_fcfa: params.subtotalFcfa,
          fee_fcfa: params.feeFcfa,
          total_fcfa: params.totalFcfa,
          merchant_net_fcfa: merchantNetFcfa,
          payment_status: "PENDING",
          payout_status: "NONE",
          is_demo: params.isDemo,
        })
        .select("*")
        .single();

      if (!insertErr && created) {
        return { order: created as Order, usingFallbackDb: false };
      }
      if (insertErr && !isMissingTableError(insertErr)) {
        throw insertErr;
      }
    } else if (seqErr && !isMissingTableError(seqErr)) {
      throw seqErr;
    }
  }

  const demo = getDemoStore();
  const orderNumber = `#${demo.seq++}`;
  const order: Order = {
    id: crypto.randomUUID(),
    reference,
    order_number: orderNumber,
    restaurant_id: params.restaurant.id,
    customer_name: params.customerName,
    customer_phone: params.customerPhone,
    pickup_eta: params.pickupEta,
    items_json: params.items,
    notes: params.notes,
    subtotal_fcfa: params.subtotalFcfa,
    fee_fcfa: params.feeFcfa,
    total_fcfa: params.totalFcfa,
    merchant_net_fcfa: merchantNetFcfa,
    payment_status: "PENDING",
    yengapay_intent_id: null,
    yengapay_trans_id: null,
    yengapay_operator: null,
    paid_at: null,
    payout_due_at: null,
    payout_status: "NONE",
    payout_id: null,
    whatsapp_sent_at: null,
    whatsapp_error: null,
    is_demo: params.isDemo,
    created_at: new Date().toISOString(),
  };
  demo.orders.unshift(order);
  return { order, usingFallbackDb: true };
}

export async function attachIntentToOrder(
  orderId: string,
  intentId: string
): Promise<void> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb
      .from("orders")
      .update({ yengapay_intent_id: intentId })
      .eq("id", orderId);
    if (!error || !isMissingTableError(error)) return;
  }

  const demo = getDemoStore();
  const target = demo.orders.find((o) => o.id === orderId);
  if (target) target.yengapay_intent_id = intentId;
}

export async function getOrderByReference(reference: string): Promise<{
  order: Order | null;
  restaurant: Restaurant | null;
  usingFallbackDb: boolean;
}> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data: order, error } = await sb
      .from("orders")
      .select("*")
      .eq("reference", reference)
      .maybeSingle();

    if (!error) {
      if (!order) return { order: null, restaurant: null, usingFallbackDb: false };
      const { data: restaurant } = await sb
        .from("restaurants")
        .select("*")
        .eq("id", order.restaurant_id)
        .maybeSingle();
      return {
        order: order as Order,
        restaurant: (restaurant as Restaurant) ?? null,
        usingFallbackDb: false,
      };
    }

    if (!isMissingTableError(error)) {
      throw error;
    }
  }

  const demo = getDemoStore();
  const order = demo.orders.find((o) => o.reference === reference) ?? null;
  const restaurant = order
    ? demo.restaurants.find((r) => r.id === order.restaurant_id) ?? null
    : null;
  return { order, restaurant, usingFallbackDb: true };
}

/**
 * Idempotently transitions PENDING -> PAID, schedules T+30min payout, and dispatches WhatsApp alert.
 */
export async function markOrderAsPaid(params: {
  reference: string;
  transId: string | null;
  operator: string | null;
  isDemo?: boolean;
}): Promise<{ order: Order | null; newlyPaid: boolean }> {
  const now = new Date();
  const payoutDue = new Date(now.getTime() + 30 * 60 * 1000);
  const nowIso = now.toISOString();
  const payoutDueIso = payoutDue.toISOString();

  const sb = getSupabaseAdmin();
  if (sb) {
    const { data: existing, error: fetchErr } = await sb
      .from("orders")
      .select("*")
      .eq("reference", params.reference)
      .maybeSingle();

    if (!fetchErr) {
      if (!existing) return { order: null, newlyPaid: false };
      if (existing.payment_status === "PAID") {
        return { order: existing as Order, newlyPaid: false };
      }

      const { data: updated, error: updateErr } = await sb
        .from("orders")
        .update({
          payment_status: "PAID",
          yengapay_trans_id: params.transId,
          yengapay_operator: params.operator,
          paid_at: nowIso,
          payout_due_at: payoutDueIso,
          payout_status: "SCHEDULED",
          is_demo: params.isDemo ?? existing.is_demo,
        })
        .eq("id", existing.id)
        .eq("payment_status", "PENDING")
        .select("*")
        .maybeSingle();

      if (updateErr) throw updateErr;
      if (!updated) {
        const { data: reloaded } = await sb
          .from("orders")
          .select("*")
          .eq("id", existing.id)
          .single();
        return { order: reloaded as Order, newlyPaid: false };
      }

      const { data: restaurant } = await sb
        .from("restaurants")
        .select("*")
        .eq("id", updated.restaurant_id)
        .single();

      if (restaurant) {
        const waResult = await sendOrderPaidWhatsApp(
          restaurant as Restaurant,
          updated as Order
        );
        await sb
          .from("orders")
          .update({
            whatsapp_sent_at: waResult.sent ? new Date().toISOString() : null,
            whatsapp_error: waResult.sent ? null : waResult.error ?? "DEMO_MODE",
          })
          .eq("id", updated.id);
        updated.whatsapp_sent_at = waResult.sent ? new Date().toISOString() : null;
        updated.whatsapp_error = waResult.sent ? null : waResult.error ?? "DEMO_MODE";
      }

      return { order: updated as Order, newlyPaid: true };
    }

    if (!isMissingTableError(fetchErr)) throw fetchErr;
  }

  const demo = getDemoStore();
  const order = demo.orders.find((o) => o.reference === params.reference);
  if (!order) return { order: null, newlyPaid: false };
  if (order.payment_status === "PAID") return { order, newlyPaid: false };

  order.payment_status = "PAID";
  order.yengapay_trans_id = params.transId;
  order.yengapay_operator = params.operator;
  order.paid_at = nowIso;
  order.payout_due_at = payoutDueIso;
  order.payout_status = "SCHEDULED";
  order.is_demo = params.isDemo ?? order.is_demo;

  const restaurant = demo.restaurants.find((r) => r.id === order.restaurant_id);
  if (restaurant) {
    const waResult = await sendOrderPaidWhatsApp(restaurant, order);
    order.whatsapp_sent_at = waResult.sent ? new Date().toISOString() : null;
    order.whatsapp_error = waResult.sent ? null : waResult.error ?? "DEMO_MODE";
  }

  return { order, newlyPaid: true };
}

export async function processDuePayouts(): Promise<{
  processedBatches: number;
  processedOrders: number;
  skippedReason?: string;
}> {
  const sb = getSupabaseAdmin();
  let claimedOrders: Order[] = [];
  let usingFallbackDb = false;

  if (sb) {
    const { data, error } = await sb.rpc("claim_due_orders", { p_limit: 50 });
    if (!error) {
      claimedOrders = (data ?? []) as Order[];
    } else if (!isMissingTableError(error)) {
      throw error;
    } else {
      usingFallbackDb = true;
    }
  } else {
    usingFallbackDb = true;
  }

  if (usingFallbackDb) {
    const demo = getDemoStore();
    const nowMs = Date.now();
    for (const o of demo.orders) {
      if (
        o.payment_status === "PAID" &&
        o.payout_status === "SCHEDULED" &&
        o.payout_due_at &&
        new Date(o.payout_due_at).getTime() <= nowMs
      ) {
        o.payout_status = "PROCESSING";
        claimedOrders.push(o);
      }
    }
  }

  if (claimedOrders.length === 0) {
    return { processedBatches: 0, processedOrders: 0 };
  }

  // Group due orders by restaurant to send 1 clean payout per restaurant window
  const byRestaurant = new Map<string, Order[]>();
  for (const order of claimedOrders) {
    const bucket = byRestaurant.get(order.restaurant_id) ?? [];
    bucket.push(order);
    byRestaurant.set(order.restaurant_id, bucket);
  }

  let processedBatches = 0;

  for (const [restaurantId, orders] of byRestaurant.entries()) {
    const totalNetFcfa = orders.reduce((acc, o) => acc + o.merchant_net_fcfa, 0);
    const orderIds = orders.map((o) => o.id);
    const orderLabels = orders.map((o) => o.order_number).join(", ");
    const allDemoOrders = orders.every((o) => o.is_demo);

    let restaurant: Restaurant | null = null;
    if (!usingFallbackDb && sb) {
      const { data: r } = await sb
        .from("restaurants")
        .select("*")
        .eq("id", restaurantId)
        .single();
      restaurant = (r as Restaurant) ?? null;
    } else {
      restaurant =
        getDemoStore().restaurants.find((r) => r.id === restaurantId) ?? null;
    }

    if (!restaurant) continue;

    let payoutStatus: "PENDING" | "SUCCESS" | "FAILED" = "PENDING";
    let yengapayPayoutId: string | null = null;
    let feesFcfa = Math.ceil(totalNetFcfa * 0.015);
    let errorMessage: string | null = null;
    const isDemoPayout = allDemoOrders || !hasYengaPayPayoutCredentials();

    if (isDemoPayout) {
      payoutStatus = "SUCCESS";
      yengapayPayoutId = `DEMO-PO-${Date.now().toString(36).toUpperCase()}`;
    } else {
      try {
        const res = await createYengaPayPayout({
          amountFcfa: totalNetFcfa,
          paymentMethod: restaurant.payout_method,
          destNumber: restaurant.payout_phone,
          destName: restaurant.name,
          description: `Reversement Chim Food (${orderLabels})`,
        });
        payoutStatus = res.status;
        yengapayPayoutId = res.payoutId;
        feesFcfa = res.feesFcfa;
      } catch (err) {
        payoutStatus = "FAILED";
        errorMessage = err instanceof Error ? err.message : "Payout failed";
      }
    }

    const orderPayoutState =
      payoutStatus === "SUCCESS"
        ? "PAID_OUT"
        : payoutStatus === "FAILED"
          ? "FAILED"
          : "PROCESSING";

    if (!usingFallbackDb && sb) {
      const { data: payoutRow } = await sb
        .from("payouts")
        .insert({
          restaurant_id: restaurantId,
          order_ids: orderIds,
          amount_fcfa: totalNetFcfa,
          fees_fcfa: feesFcfa,
          dest_number: restaurant.payout_phone,
          payment_method: restaurant.payout_method,
          yengapay_payout_id: yengapayPayoutId,
          status: payoutStatus,
          error_message: errorMessage,
          is_demo: isDemoPayout,
          processed_at: payoutStatus === "SUCCESS" ? new Date().toISOString() : null,
        })
        .select("id")
        .single();

      await sb
        .from("orders")
        .update({
          payout_status: orderPayoutState,
          payout_id: payoutRow?.id ?? null,
        })
        .in("id", orderIds);
    } else {
      const demo = getDemoStore();
      const payoutId = crypto.randomUUID();
      demo.payouts.unshift({
        id: payoutId,
        restaurant_id: restaurantId,
        order_ids: orderIds,
        amount_fcfa: totalNetFcfa,
        fees_fcfa: feesFcfa,
        dest_number: restaurant.payout_phone,
        payment_method: restaurant.payout_method,
        yengapay_payout_id: yengapayPayoutId,
        status: payoutStatus,
        error_message: errorMessage,
        is_demo: isDemoPayout,
        created_at: new Date().toISOString(),
        processed_at: payoutStatus === "SUCCESS" ? new Date().toISOString() : null,
      });

      for (const o of orders) {
        o.payout_status = orderPayoutState;
        o.payout_id = payoutId;
      }
    }

    processedBatches += 1;
  }

  return {
    processedBatches,
    processedOrders: claimedOrders.length,
  };
}

export async function updatePayoutWebhookStatus(params: {
  yengapayPayoutId: string;
  status: "SUCCESS" | "FAILED";
  errorMessage: string | null;
}): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;

  const { data: payout, error } = await sb
    .from("payouts")
    .update({
      status: params.status,
      error_message: params.errorMessage,
      processed_at: new Date().toISOString(),
    })
    .eq("yengapay_payout_id", params.yengapayPayoutId)
    .select("id, order_ids")
    .maybeSingle();

  if (error || !payout) return;

  await sb
    .from("orders")
    .update({
      payout_status: params.status === "SUCCESS" ? "PAID_OUT" : "FAILED",
    })
    .in("id", payout.order_ids as string[]);
}

export async function getCaisseDashboardData(slug = "chim-food"): Promise<{
  restaurant: Restaurant | null;
  menuItems: MenuItem[];
  orders: Order[];
  payouts: PayoutRecord[];
  usingFallbackDb: boolean;
}> {
  // Opportunistically flush any due 30-min payouts when /caisse checks in
  await processDuePayouts().catch(() => undefined);

  const { restaurant, menuItems, usingFallbackDb } = await getRestaurantWithMenu(slug);
  if (!restaurant) {
    return {
      restaurant: null,
      menuItems: [],
      orders: [],
      payouts: [],
      usingFallbackDb,
    };
  }

  const sb = getSupabaseAdmin();
  if (!usingFallbackDb && sb) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [ordersRes, payoutsRes] = await Promise.all([
      sb
        .from("orders")
        .select("*")
        .eq("restaurant_id", restaurant.id)
        .eq("payment_status", "PAID")
        .gte("created_at", startOfDay.toISOString())
        .order("created_at", { ascending: false })
        .limit(50),
      sb
        .from("payouts")
        .select("*")
        .eq("restaurant_id", restaurant.id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    return {
      restaurant,
      menuItems,
      orders: (ordersRes.data ?? []) as Order[],
      payouts: (payoutsRes.data ?? []) as PayoutRecord[],
      usingFallbackDb: false,
    };
  }

  const demo = getDemoStore();
  return {
    restaurant,
    menuItems,
    orders: demo.orders.filter(
      (o) => o.restaurant_id === restaurant.id && o.payment_status === "PAID"
    ),
    payouts: demo.payouts.filter((p) => p.restaurant_id === restaurant.id),
    usingFallbackDb: true,
  };
}

export async function updateRestaurantControl(params: {
  restaurantId: string;
  isOpen?: boolean;
  payoutPhone?: string;
  payoutMethod?: PayoutMethod;
  menuItemId?: string;
  menuItemAvailable?: boolean;
}): Promise<void> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const restPatch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof params.isOpen === "boolean") restPatch.is_open = params.isOpen;
    if (params.payoutPhone) restPatch.payout_phone = params.payoutPhone;
    if (params.payoutMethod) restPatch.payout_method = params.payoutMethod;

    if (Object.keys(restPatch).length > 1) {
      const { error } = await sb
        .from("restaurants")
        .update(restPatch)
        .eq("id", params.restaurantId);
      if (error && !isMissingTableError(error)) throw error;
      if (!error && params.menuItemId && typeof params.menuItemAvailable === "boolean") {
        await sb
          .from("menu_items")
          .update({ is_available: params.menuItemAvailable })
          .eq("id", params.menuItemId)
          .eq("restaurant_id", params.restaurantId);
        return;
      }
      if (!error) return;
    } else if (params.menuItemId && typeof params.menuItemAvailable === "boolean") {
      const { error } = await sb
        .from("menu_items")
        .update({ is_available: params.menuItemAvailable })
        .eq("id", params.menuItemId)
        .eq("restaurant_id", params.restaurantId);
      if (!error) return;
      if (!isMissingTableError(error)) throw error;
    }
  }

  const demo = getDemoStore();
  const r = demo.restaurants.find((item) => item.id === params.restaurantId);
  if (r) {
    if (typeof params.isOpen === "boolean") r.is_open = params.isOpen;
    if (params.payoutPhone) r.payout_phone = params.payoutPhone;
    if (params.payoutMethod) r.payout_method = params.payoutMethod;
  }
  if (params.menuItemId && typeof params.menuItemAvailable === "boolean") {
    const m = demo.menuItems.find(
      (item) =>
        item.id === params.menuItemId && item.restaurant_id === params.restaurantId
    );
    if (m) m.is_available = params.menuItemAvailable;
  }
}

export async function saveOtpChallenge(params: {
  restaurantId: string;
  phone: string;
  otpHash: string;
  expiresAtIso: string;
}): Promise<void> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb.from("otp_sessions").insert({
      restaurant_id: params.restaurantId,
      phone: params.phone,
      otp_hash: params.otpHash,
      otp_expires_at: params.expiresAtIso,
      attempts: 0,
    });
    if (!error) return;
    if (!isMissingTableError(error)) throw error;
  }

  getDemoStore().otpChallenges.set(`${params.restaurantId}:${params.phone}`, {
    codeHash: params.otpHash,
    expiresAt: new Date(params.expiresAtIso).getTime(),
    attempts: 0,
  });
}

export async function verifyOtpChallenge(params: {
  restaurantId: string;
  phone: string;
  otpHash: string;
}): Promise<{ ok: boolean; error?: string }> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data: latest, error } = await sb
      .from("otp_sessions")
      .select("*")
      .eq("restaurant_id", params.restaurantId)
      .eq("phone", params.phone)
      .not("otp_hash", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error) {
      if (!latest) return { ok: false, error: "Aucun code demandé pour ce numéro." };
      if ((latest.attempts ?? 0) >= 5) {
        return { ok: false, error: "Trop de tentatives. Demandez un nouveau code." };
      }
      if (new Date(latest.otp_expires_at).getTime() < Date.now()) {
        return { ok: false, error: "Code expiré. Demandez un nouveau code." };
      }
      if (latest.otp_hash !== params.otpHash) {
        await sb
          .from("otp_sessions")
          .update({ attempts: (latest.attempts ?? 0) + 1 })
          .eq("id", latest.id);
        return { ok: false, error: "Code OTP invalide." };
      }
      await sb
        .from("otp_sessions")
        .update({ otp_hash: null })
        .eq("id", latest.id);
      return { ok: true };
    }
    if (!isMissingTableError(error)) throw error;
  }

  const key = `${params.restaurantId}:${params.phone}`;
  const challenge = getDemoStore().otpChallenges.get(key);
  if (!challenge) return { ok: false, error: "Aucun code demandé pour ce numéro." };
  if (challenge.attempts >= 5) {
    return { ok: false, error: "Trop de tentatives. Demandez un nouveau code." };
  }
  if (challenge.expiresAt < Date.now()) {
    return { ok: false, error: "Code expiré. Demandez un nouveau code." };
  }
  if (challenge.codeHash !== params.otpHash) {
    challenge.attempts += 1;
    return { ok: false, error: "Code OTP invalide." };
  }
  getDemoStore().otpChallenges.delete(key);
  return { ok: true };
}

export async function forceMarkDemoOrderFastPayout(
  reference: string
): Promise<Order | null> {
  const sb = getSupabaseAdmin();
  const pastDue = new Date(Date.now() - 60 * 1000).toISOString();
  if (sb) {
    const { data, error } = await sb
      .from("orders")
      .update({ payout_due_at: pastDue })
      .eq("reference", reference)
      .eq("is_demo", true)
      .eq("payout_status", "SCHEDULED")
      .select("*")
      .maybeSingle();
    if (!error && data) {
      await processDuePayouts();
      const { order } = await getOrderByReference(reference);
      return order;
    }
  }
  const demo = getDemoStore();
  const o = demo.orders.find((item) => item.reference === reference);
  if (o && o.is_demo && o.payout_status === "SCHEDULED") {
    o.payout_due_at = pastDue;
    await processDuePayouts();
    return o;
  }
  return null;
}
