import { notFound } from "next/navigation";
import { getRestaurantWithMenu, isDemoModeEnabled } from "@/lib/data";
import { ChimOrderExperience } from "@/components/chim-order-experience";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { restaurant, menuItems } = await getRestaurantWithMenu("chim-food");

  if (!restaurant) {
    notFound();
  }

  return (
    <ChimOrderExperience
      restaurant={restaurant}
      menuItems={menuItems}
      demoMode={isDemoModeEnabled()}
    />
  );
}
