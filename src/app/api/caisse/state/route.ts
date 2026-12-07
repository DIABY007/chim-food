import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveCaisseSession } from "@/lib/auth";
import {
  getCaisseDashboardData,
  getIntegrationFlags,
  processDuePayouts,
  updateRestaurantControl,
} from "@/lib/data";

export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug") || "chim-food";
  const session = await getActiveCaisseSession(slug);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  try {
    const [dashboard, flags] = await Promise.all([
      getCaisseDashboardData(slug),
      getIntegrationFlags(),
    ]);
    return NextResponse.json({ ...dashboard, flags });
  } catch (err) {
    console.error("GET /api/caisse/state error:", err);
    return NextResponse.json(
      { error: "Erreur lors du chargement de la caisse." },
      { status: 500 }
    );
  }
}

const PatchSchema = z.object({
  slug: z.string().min(1).default("chim-food"),
  isOpen: z.boolean().optional(),
  menuItemId: z.string().optional(),
  menuItemAvailable: z.boolean().optional(),
  payoutPhone: z.string().trim().min(8).max(20).optional(),
  payoutMethod: z
    .enum(["ORANGE_MONEY", "MOOV_MONEY", "SANK_MONEY", "TELECEL_MONEY"])
    .optional(),
  flushDuePayouts: z.boolean().optional(),
});

export async function PATCH(req: Request) {
  try {
    const raw = await req.json();
    const parsed = PatchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Paramètres invalides." },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const session = await getActiveCaisseSession(input.slug);
    if (!session) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    }

    if (input.flushDuePayouts) {
      await processDuePayouts();
    } else {
      await updateRestaurantControl({
        restaurantId: session.restaurantId,
        isOpen: input.isOpen,
        menuItemId: input.menuItemId,
        menuItemAvailable: input.menuItemAvailable,
        payoutPhone: input.payoutPhone,
        payoutMethod: input.payoutMethod,
      });
    }

    const [dashboard, flags] = await Promise.all([
      getCaisseDashboardData(input.slug),
      getIntegrationFlags(),
    ]);

    return NextResponse.json({ ...dashboard, flags });
  } catch (err) {
    console.error("PATCH /api/caisse/state error:", err);
    return NextResponse.json(
      { error: "Impossible de mettre à jour la caisse." },
      { status: 500 }
    );
  }
}
