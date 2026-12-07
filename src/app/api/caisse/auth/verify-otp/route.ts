import { NextResponse } from "next/server";
import { z } from "zod";
import {
  CAISSE_COOKIE_NAME,
  hashOtpCode,
  signCaisseSessionToken,
} from "@/lib/auth";
import { getRestaurantWithMenu, verifyOtpChallenge } from "@/lib/data";
import { normalizeBurkinaPhone } from "@/lib/whatsapp";

const VerifyOtpSchema = z.object({
  slug: z.string().min(1).default("chim-food"),
  phone: z.string().trim().min(8).max(20),
  code: z.string().trim().length(6, "Le code OTP contient 6 chiffres."),
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = VerifyOtpSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Code OTP invalide." },
        { status: 400 }
      );
    }

    const { slug, phone, code } = parsed.data;
    const { restaurant } = await getRestaurantWithMenu(slug);
    if (!restaurant) {
      return NextResponse.json(
        { error: "Restaurant introuvable." },
        { status: 404 }
      );
    }

    const normalizedPhone = normalizeBurkinaPhone(phone);
    const otpHash = hashOtpCode(normalizedPhone, code);

    const check = await verifyOtpChallenge({
      restaurantId: restaurant.id,
      phone: normalizedPhone,
      otpHash,
    });

    if (!check.ok) {
      return NextResponse.json(
        { error: check.error ?? "Code invalide." },
        { status: 401 }
      );
    }

    const token = signCaisseSessionToken({
      restaurantId: restaurant.id,
      slug: restaurant.slug,
      phone: normalizedPhone,
    });

    const response = NextResponse.json({ authenticated: true });
    response.cookies.set(CAISSE_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 45,
    });

    return response;
  } catch (err) {
    console.error("POST /api/caisse/auth/verify-otp error:", err);
    return NextResponse.json(
      { error: "Impossible de vérifier le code OTP." },
      { status: 500 }
    );
  }
}
