import { notFound } from "next/navigation";
import { findPharmacy, pharmacies } from "@/features/pharmacy/catalog";
import { PharmacyStorefront } from "@/features/pharmacy/pharmacy-storefront";

export const instant = false;

export function generateStaticParams() {
  return pharmacies.map((pharmacy) => ({ slug: pharmacy.slug }));
}

export default async function PharmacyStorePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const pharmacy = findPharmacy(slug);
  if (!pharmacy) notFound();
  return <PharmacyStorefront pharmacy={pharmacy} />;
}
