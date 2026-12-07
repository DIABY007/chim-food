import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { hashOtpCode } from "@/lib/auth";
import {
  getRestaurantWithMenu,
  isDemoModeEnabled,
  saveOtpChallenge,
} from "@/lib/data";
import {
  hasWhatsAppCredentials,
  normalizeBurkinaPhone,
  sendCaisseOtpWhatsApp,
} from "@/lib/whatsapp";

const RequestOtpSchema = z.object({
  slug: z.string().min(1).default("chim-food"),
  phone: z.string().trim().min(8, "Entrez un numéro valide.").max(20),
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = RequestOtpSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Numéro invalide." },
        { status: 400 }
      );
    }

    const { slug, phone } = parsed.data;
    const { restaurant } = await getRestaurantWithMenu(slug);
    if (!restaurant) {
      return NextResponse.json(
        { error: "Restaurant introuvable." },
        { status: 404 }
      );
    }

    const normalizedInput = normalizeBurkinaPhone(phone);
    const allowedNumbers = new Set([
      normalizeBurkinaPhone(restaurant.whatsapp_number),
      normalizeBurkinaPhone(restaurant.phone),
    ]);

    if (!allowedNumbers.has(normalizedInput)) {
      return NextResponse.json(
        {
          error:
            "Ce numéro ne correspond pas au numéro WhatsApp gérant enregistré pour Chim Food.",
        },
        { status: 403 }
      );
    }

    const code = String(crypto.randomInt(100000, 999999));
    const otpHash = hashOtpCode(normalizedInput, code);
    const expiresAtIso = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await saveOtpChallenge({
      restaurantId: restaurant.id,
      phone: normalizedInput,
      otpHash,
      expiresAtIso,
    });

    const waResult = await sendCaisseOtpWhatsApp(normalizedInput, code);
    const demoMode = isDemoModeEnabled();

    if (!hasWhatsAppCredentials()) {
      if (!demoMode) {
        return NextResponse.json(
          { error: "Passerelle WhatsApp (Evolution API / Meta) non configurée." },
          { status: 503 }
        );
      }
      return NextResponse.json({
        sent: true,
        mode: "demo",
        demoOtp: code,
      });
    }

    if (!waResult.sent) {
      return NextResponse.json(
        {
          error:
            waResult.error ??
            "Impossible d'envoyer le code OTP par WhatsApp pour le moment.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      sent: true,
      mode: "live",
    });
  } catch (err) {
    console.error("POST /api/caisse/auth/request-otp error:", err);
    return NextResponse.json(
      { error: "Erreur lors de l'envoi du code OTP." },
      { status: 500 }
    );
  }
}
