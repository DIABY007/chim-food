import type { Order, Restaurant } from "./types";

interface EvolutionConfig {
  url: string;
  apiKey: string;
  instance: string;
}

function getEvolutionConfig(): EvolutionConfig | null {
  const url = process.env.EVOLUTION_API_URL?.trim().replace(/\/+$/, "");
  const apiKey = process.env.EVOLUTION_API_KEY?.trim();
  if (!url || !apiKey) return null;

  let instance = (process.env.EVOLUTION_SYSTEM_INSTANCE || "System").trim();
  if (instance.toLowerCase() === "system") {
    instance = "System";
  }
  return { url, apiKey, instance };
}

export function hasEvolutionCredentials(): boolean {
  return getEvolutionConfig() !== null;
}

export function hasMetaWhatsAppCredentials(): boolean {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
}

export function hasWhatsAppCredentials(): boolean {
  return hasEvolutionCredentials() || hasMetaWhatsAppCredentials();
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
    .map(
      (item) =>
        `${item.qty}x ${item.name} (${item.line_total_fcfa.toLocaleString("fr-FR")} F)`
    )
    .join(" • ");
}

export interface WhatsAppDispatchResult {
  sent: boolean;
  mode: "live" | "demo";
  provider?: "evolution" | "meta";
  messageId?: string;
  error?: string;
}

async function sendEvolutionText(
  phoneNumber: string,
  text: string
): Promise<WhatsAppDispatchResult> {
  const cfg = getEvolutionConfig();
  if (!cfg) {
    return {
      sent: false,
      mode: "demo",
      error: "WHATSAPP_NOT_CONFIGURED",
    };
  }

  const number = normalizeBurkinaPhone(phoneNumber);
  if (number.length < 10) {
    return {
      sent: false,
      mode: "live",
      provider: "evolution",
      error: "Numéro WhatsApp destinataire invalide",
    };
  }

  try {
    const endpoint = `${cfg.url}/message/sendText/${encodeURIComponent(cfg.instance)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        apikey: cfg.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ number, text }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        sent: false,
        mode: "live",
        provider: "evolution",
        error: `Evolution API ${res.status}: ${JSON.stringify(data)}`,
      };
    }

    const messageId =
      typeof data?.key?.id === "string"
        ? data.key.id
        : typeof data?.messageId === "string"
          ? data.messageId
          : undefined;

    return {
      sent: true,
      mode: "live",
      provider: "evolution",
      messageId,
    };
  } catch (err) {
    return {
      sent: false,
      mode: "live",
      provider: "evolution",
      error: err instanceof Error ? err.message : "Evolution API request failed",
    };
  }
}

export async function sendOrderPaidWhatsApp(
  restaurant: Restaurant,
  order: Order
): Promise<WhatsAppDispatchResult> {
  const itemsBullets = order.items_json
    .map(
      (item) =>
        `• ${item.qty}x ${item.name} (${item.line_total_fcfa.toLocaleString("fr-FR")} FCFA)`
    )
    .join("\n");
  const noteText = order.notes?.trim() ? order.notes.trim() : "Aucune précision";

  if (hasEvolutionCredentials()) {
    const text = [
      `🔥 *${restaurant.name.toUpperCase()} — COMMANDE PAYÉE*`,
      `🎫 Ticket comptoir : *${order.order_number}*`,
      `👤 Client : ${order.customer_name} (+${normalizeBurkinaPhone(order.customer_phone)})`,
      `🕒 Retrait souhaité : *${order.pickup_eta}*`,
      ``,
      `🌯 *Détail :*`,
      itemsBullets,
      ``,
      `📝 Précision : ${noteText}`,
      `💰 *PAYÉ EN LIGNE : ${order.total_fcfa.toLocaleString("fr-FR")} FCFA*`,
      `📎 Réf : ${order.reference}`,
    ].join("\n");

    return sendEvolutionText(restaurant.whatsapp_number, text);
  }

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
        provider: "meta",
        error: `Meta API ${res.status}: ${JSON.stringify(data)}`,
      };
    }
    return {
      sent: true,
      mode: "live",
      provider: "meta",
      messageId: data?.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      sent: false,
      mode: "live",
      provider: "meta",
      error: err instanceof Error ? err.message : "Unknown WhatsApp error",
    };
  }
}

export async function sendCaisseOtpWhatsApp(
  phone: string,
  otpCode: string
): Promise<WhatsAppDispatchResult> {
  if (hasEvolutionCredentials()) {
    const text = [
      `🔐 *Chim Food — Connexion Caisse*`,
      ``,
      `Votre code d'accès à 6 chiffres est : *${otpCode}*`,
      ``,
      `Valable 10 minutes. Ne partagez jamais ce code.`,
    ].join("\n");

    return sendEvolutionText(phone, text);
  }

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
        provider: "meta",
        error: `Meta OTP API ${res.status}: ${JSON.stringify(data)}`,
      };
    }
    return {
      sent: true,
      mode: "live",
      provider: "meta",
      messageId: data?.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      sent: false,
      mode: "live",
      provider: "meta",
      error: err instanceof Error ? err.message : "Unknown WhatsApp OTP error",
    };
  }
}
