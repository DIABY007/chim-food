import { notFound } from "next/navigation";
import { getActiveCaisseSession } from "@/lib/auth";
import {
  getCaisseDashboardData,
  getIntegrationFlags,
  getRestaurantWithMenu,
} from "@/lib/data";
import { CaisseClient } from "@/components/caisse-client";

export const dynamic = "force-dynamic";

export default async function CaisseSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { restaurant } = await getRestaurantWithMenu(slug);

  if (!restaurant) {
    notFound();
  }

  const session = await getActiveCaisseSession(slug);
  let initialDashboard = null;

  if (session) {
    const [dashboard, flags] = await Promise.all([
      getCaisseDashboardData(slug),
      getIntegrationFlags(),
    ]);
    if (dashboard.restaurant) {
      initialDashboard = {
        restaurant: dashboard.restaurant,
        menuItems: dashboard.menuItems,
        orders: dashboard.orders,
        payouts: dashboard.payouts,
        usingFallbackDb: dashboard.usingFallbackDb,
        flags,
      };
    }
  }

  const defaultWhatsAppHint = restaurant.whatsapp_number
    .replace(/^\+?226/, "")
    .trim();

  return (
    <CaisseClient
      slug={slug}
      initialAuthenticated={Boolean(session && initialDashboard)}
      initialDashboard={initialDashboard}
      defaultWhatsAppHint={defaultWhatsAppHint}
    />
  );
}
