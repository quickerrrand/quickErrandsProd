import { notFound } from "next/navigation";
import { Storefront } from "@/features/commerce/storefront";
import { findVendor, type Vendor } from "@/features/commerce/catalog";
import { ApiError } from "@/lib/api/api-client";
import { storefrontApi } from "@/lib/api/storefront.api";
import { isDemoMode } from "@/lib/demo-mode";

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
  if (isDemoMode) {
    vendor = findVendor(slug);
  } else {
    try {
      vendor = await storefrontApi.getStore(slug);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error; // handled by error.tsx with a Retry button
    }
  }

  if (!vendor) notFound();
  return <Storefront vendor={vendor} origin={from} />;
}
