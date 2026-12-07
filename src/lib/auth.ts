import crypto from "crypto";
import { cookies } from "next/headers";

export const CAISSE_COOKIE_NAME = "chim_caisse_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 45; // 45 days long-lived stand session

function getSessionSecret(): string {
  return (
    process.env.CAISSE_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "chim-food-fallback-dev-secret-2026"
  );
}

export function hashOtpCode(phone: string, code: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(`otp:${phone}:${code}`)
    .digest("hex");
}

export function hashSessionToken(token: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(`session:${token}`)
    .digest("hex");
}

export interface SignedCaissePayload {
  restaurantId: string;
  slug: string;
  phone: string;
  exp: number;
}

export function signCaisseSessionToken(payload: {
  restaurantId: string;
  slug: string;
  phone: string;
}): string {
  const full: SignedCaissePayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyCaisseSessionToken(
  rawToken: string | undefined
): SignedCaissePayload | null {
  if (!rawToken || !rawToken.includes(".")) return null;
  const [encoded, sig] = rawToken.split(".");
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  if (
    expectedSig.length !== sig.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(sig))
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SignedCaissePayload;
    if (!parsed.restaurantId || !parsed.exp || parsed.exp < Date.now() / 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getActiveCaisseSession(
  expectedSlug?: string
): Promise<SignedCaissePayload | null> {
  const jar = await cookies();
  const token = jar.get(CAISSE_COOKIE_NAME)?.value;
  const payload = verifyCaisseSessionToken(token);
  if (!payload) return null;
  if (expectedSlug && payload.slug !== expectedSlug) return null;
  return payload;
}

export function isCronAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") ?? "";
  const headerSecret = req.headers.get("x-cron-secret") ?? "";
  return auth === `Bearer ${secret}` || headerSecret === secret;
}
