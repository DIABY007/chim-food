import CaisseSlugPage from "@/app/[slug]/caisse/page";

export const dynamic = "force-dynamic";

export default function DefaultCaissePage() {
  return <CaisseSlugPage params={Promise.resolve({ slug: "chim-food" })} />;
}
