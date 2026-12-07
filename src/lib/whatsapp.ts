import type { Order, Restaurant } from "./types";

export function hasWhatsAppCredentials(): boolean {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
}

export function normalizeBurkinaPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 8) {
    return `226${digits}`;
  }
  if (digits.startsWith("00226")) {
    return digits.slice(2);
  }
  return digits;
}

export function formatOrderSummaryLine(order: Order): string {
  return order.items_json
    .map((item) => `${item.qty}x ${item.name} (${item.line_total_fcfa.toLocaleString("fr-FR")} F)`)
    .join(" • ");
}

export interface WhatsAppDispatchResult {
  sent: boolean;
  mode: "live" | "demo";
  messageId?: string;
  error?: string;
}

export async function sendOrderPaidWhatsApp(
  restaurant: Restaurant,
  order: Order
): Promise<WhatsAppDispatchResult> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (!token || !phoneNumberId) {
    return {
      sent: false,
      mode: "demo",
      error: "WHATSAPP_NOT_CONFIGURED",
    };
  }

  const to = normalizeBurkinaPhone(restaurant.whatsapp_number);
  const templateName =
    process.env.WHATSAPP_ORDER_TEMPLATE_NAME?.trim() || "chim_nouvelle_commande";
  const lang = process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "fr";
  const itemsSummary = formatOrderSummaryLine(order);
  const noteText = order.notes?.trim() ? order.notes.trim() : "Aucune précision";

  const body = {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: templateName,
      language: { code: lang },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: order.order_number },
            { type: "text", text: `${order.customer_name} (${order.customer_phone})` },
            { type: "text", text: order.pickup_eta },
            { type: "text", text: `${itemsSummary} | Note: ${noteText}` },
            { type: "text", text: `${order.total_fcfa.toLocaleString("fr-FR")} FCFA` },
          ],
        },
      ],
    },
  };

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        sent: false,
        mode: "live",
        error: `Meta API ${res.status}: ${JSON.stringify(data)}`,
      };
    }
    return {
      sent: true,
      mode: "live",
      messageId: data?.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      sent: false,
      mode: "live",
      error: err instanceof Error ? err.message : "Unknown WhatsApp error",
    };
  }
}

export async function sendCaisseOtpWhatsApp(
  phone: string,
  otpCode: string
): Promise<WhatsAppDispatchResult> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (!token || !phoneNumberId) {
    return {
      sent: false,
      mode: "demo",
      error: "WHATSAPP_NOT_CONFIGURED",
    };
  }

  const to = normalizeBurkinaPhone(phone);
  const templateName =
    process.env.WHATSAPP_OTP_TEMPLATE_NAME?.trim() || "chim_code_otp";
  const lang = process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "fr";

  const body = {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: templateName,
      language: { code: lang },
      components: [
        {
          type: "body",
          parameters: [{ type: "text", text: otpCode }],
        },
        {
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [{ type: "text", text: otpCode }],
        },
      ],
    },
  };

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        sent: false,
        mode: "live",
        error: `Meta OTP API ${res.status}: ${JSON.stringify(data)}`,
      };
    }
    return {
      sent: true,
      mode: "live",
      messageId: data?.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      sent: false,
      mode: "live",
      error: err instanceof Error ? err.message : "Unknown WhatsApp OTP error",
    };
  }
}
