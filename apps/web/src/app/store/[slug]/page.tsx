import { notFound } from "next/navigation";
import { Storefront } from "@/features/commerce/storefront";
import { findVendor, type Vendor } from "@/features/commerce/catalog";
import { vendorApi } from "@/lib/api/vendor.api";

export const instant = false;

export default async function StorePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const { slug } = await params;
  const { from } = await searchParams;

  let vendor: Vendor | undefined;
  try {
    vendor = await vendorApi.getHydratedVendor(slug);
  } catch (err) {
    console.warn(`[StorePage] Failed to hydrate vendor from API for slug "${slug}":`, err);
    vendor = findVendor(slug);
  }

  if (!vendor) notFound();
  return <Storefront vendor={vendor} origin={from} />;
}
