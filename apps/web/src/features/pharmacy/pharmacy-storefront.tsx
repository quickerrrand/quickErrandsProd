"use client";

import {
  BadgeCheck,
  CheckCircle2,
  Clock3,
  FileCheck2,
  Info,
  MapPin,
  MessageCircle,
  Send,
  ShoppingBag,
  Truck,
  Upload,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { Button, ButtonLink } from "@/components/ui/button";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import { inquiryApi } from "@/lib/api";
import {
  pharmacyCategories,
  type Pharmacy,
  type PharmacyProduct,
} from "./catalog";

const categoryAnchors = pharmacyCategories.map((category) => ({
  category,
  id: `pharmacy-${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
}));

export function PharmacyStorefront({ pharmacy }: { pharmacy: Pharmacy }) {
  const router = useRouter();
  const { state, addCartItem, cartCount, cartSubtotalMinor } = useBuyerDemo();
  const [notice, setNotice] = useState("");
  const [askOpen, setAskOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [sentQuestion, setSentQuestion] = useState("");
  const [prescriptionName, setPrescriptionName] = useState("");
  const [preparedForReview, setPreparedForReview] = useState(false);

  const conversationId = `inquiry-${pharmacy.slug}`;
  const vendorBusinessId =
    pharmacy.slug === "wellcare-campus-pharmacy"
      ? "wellcare-pharmacy"
      : pharmacy.slug;
  const inquiryHref = `${routes.messages}?conversation=${conversationId}&vendorId=${encodeURIComponent(vendorBusinessId)}&vendorName=${encodeURIComponent(pharmacy.name)}&vendorKind=pharmacy`;

  const addProduct = (product: PharmacyProduct) => {
    if (product.regulated || !product.available || pharmacy.status === "Closed")
      return;
    const deliveryEligible =
      product.deliveryEligible && pharmacy.assignedRunnerEligible;
    addCartItem({
      id: `${pharmacy.slug}-${product.id}`,
      productId: product.id,
      vendorId: pharmacy.slug,
      vendorName: pharmacy.name,
      name: product.name,
      image: product.image,
      unitPriceMinor: product.priceMinor,
      quantity: 1,
      options: [],
      service: "pharmacy",
      regulated: false,
      deliveryEligible,
    });
    setNotice(
      `${product.name} added to cart${deliveryEligible ? " with eligible runner delivery" : " for pickup"}.`,
    );
  };

  const sendQuestion = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;
    inquiryApi.recordBuyerMessage({
      conversationId,
      businessId: vendorBusinessId,
      vendorName: pharmacy.name,
      buyerName:
        `${state.profile?.firstName || ""} ${state.profile?.lastName || ""}`.trim() ||
        "Campus Student",
      buyerEmail: state.profile?.email,
      text: trimmed,
    });
    setSentQuestion(trimmed);
    setQuestion("");
    setNotice("Question sent to pharmacy.");
  };

  return (
    <BuyerPage
      title={pharmacy.name}
      description={pharmacy.description}
      backHref="/services/pharmacy"
      backLabel="Pharmacy & Wellness"
    >
      <p className="sr-only" role="status" aria-live="polite">
        {notice}
      </p>
      <section className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(300px,.75fr)]">
        <div className="relative min-h-48 overflow-hidden rounded-2xl border border-border bg-surface-subtle sm:min-h-60">
          <Image
            src={pharmacy.image}
            alt={`${pharmacy.name} storefront`}
            fill
            priority
            className="object-cover"
            sizes="(min-width: 1024px) 65vw, 100vw"
          />
        </div>
        <div className="rounded-2xl border border-border bg-surface p-5">
          <p className="inline-flex items-center gap-1.5 text-sm font-medium text-success">
            <BadgeCheck className="size-4" aria-hidden /> Verified pharmacy
          </p>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="flex items-center gap-2 text-text-muted">
                <Clock3 className="size-4" aria-hidden /> Availability
              </dt>
              <dd className="font-medium">{pharmacy.hours}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="flex items-center gap-2 text-text-muted">
                <MapPin className="size-4" aria-hidden /> Location
              </dt>
              <dd className="font-medium">{pharmacy.location}</dd>
            </div>
          </dl>
          <p className="mt-5 flex gap-2 border-t border-border pt-4 text-xs leading-5 text-text-muted">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> Only
            permitted non-regulated products can be added. Availability is
            confirmed before checkout.
          </p>
        </div>
      </section>

      <section
        className="mt-3 rounded-2xl border border-border bg-surface p-4 sm:p-5"
        aria-labelledby="ask-pharmacy-heading"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-brand-soft text-action">
              <MessageCircle className="size-4" aria-hidden />
            </span>
            <div>
              <h2 id="ask-pharmacy-heading" className="text-sm font-medium">
                Need product guidance?
              </h2>
              <p className="mt-0.5 text-xs leading-5 text-text-muted">
                Ask about listed products. This demo does not provide medical
                advice.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              aria-expanded={askOpen}
              aria-controls="pharmacy-message-panel"
              onClick={() => setAskOpen((open) => !open)}
              className="w-full shrink-0 sm:w-auto"
            >
              Ask Pharmacy
            </Button>
            <ButtonLink
              href={inquiryHref}
              variant="ghost"
              className="w-full text-xs text-action hover:underline sm:w-auto"
            >
              Open chat →
            </ButtonLink>
          </div>
        </div>
        {askOpen && (
          <div
            id="pharmacy-message-panel"
            className="mt-4 border-t border-border pt-4"
          >
            {sentQuestion && (
              <div className="mb-3 rounded-xl bg-surface-subtle p-3 text-sm">
                <p>
                  <span className="font-medium">You:</span> {sentQuestion}
                </p>
                <p className="mt-1 flex items-center justify-between text-xs text-success">
                  <span>Message delivered to {pharmacy.name}.</span>
                  <Link href={inquiryHref} className="text-action font-medium hover:underline">
                    View in Messages →
                  </Link>
                </p>
              </div>
            )}
            <form
              onSubmit={sendQuestion}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <label className="flex-1">
                <span className="sr-only">Question for {pharmacy.name}</span>
                <input
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder="Ask about product availability or unlisted wellness items"
                  className="min-h-11 w-full rounded-xl border border-border bg-canvas px-4 text-sm outline-none focus:border-focus"
                />
              </label>
              <Button type="submit">
                <Send className="size-4" aria-hidden /> Send
              </Button>
            </form>
          </div>
        )}
      </section>

      <nav
        aria-label="Product categories"
        className="sticky top-[68px] z-20 -mx-4 mt-4 overflow-x-auto border-y border-border bg-canvas/95 px-4 py-2 sm:mx-0 sm:rounded-xl sm:border"
      >
        <div className="flex gap-2">
          {categoryAnchors.map(({ category, id }) => (
            <a
              key={category}
              href={`#${id}`}
              className="shrink-0 rounded-full border border-border bg-surface px-4 py-2 text-sm hover:border-border-strong"
            >
              {category}
            </a>
          ))}
        </div>
      </nav>

      <div className="mt-6 space-y-8">
        {categoryAnchors.map(({ category, id }) => {
          const products = pharmacy.products.filter(
            (product) => product.category === category,
          );
          return (
            <section
              key={category}
              id={id}
              className="scroll-mt-36"
              aria-labelledby={`${id}-heading`}
            >
              <h2 id={`${id}-heading`} className="text-lg font-semibold">
                {category}
              </h2>
              {products.length ? (
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {products.map((product) => {
                    const canOrder =
                      pharmacy.status === "Open" &&
                      product.available &&
                      !product.regulated;
                    const canDeliver =
                      canOrder &&
                      product.deliveryEligible &&
                      pharmacy.assignedRunnerEligible;
                    return (
                      <article
                        key={product.id}
                        className="overflow-hidden rounded-2xl border border-border bg-surface"
                      >
                        <div className="relative h-32 bg-surface-subtle">
                          <Image
                            src={product.image}
                            alt=""
                            fill
                            className="object-cover"
                            sizes="(min-width: 1280px) 30vw, (min-width: 640px) 50vw, 100vw"
                          />
                        </div>
                        <div className="flex min-h-52 flex-col p-4">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-medium">{product.name}</h3>
                            <span
                              className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-medium ${product.available && !product.regulated ? "bg-success-soft text-success" : "bg-surface-subtle text-text-muted"}`}
                            >
                              {product.regulated
                                ? "Restricted"
                                : product.available
                                  ? "In stock"
                                  : "Unavailable"}
                            </span>
                          </div>
                          <p className="mt-2 text-xs leading-5 text-text-muted">
                            {product.description}
                          </p>
                          {canDeliver && (
                            <p className="mt-3 flex items-center gap-1.5 text-xs text-success">
                              <Truck className="size-4" aria-hidden /> Eligible
                              runner delivery available
                            </p>
                          )}
                          <div className="mt-auto flex items-end justify-between gap-3 pt-4">
                            <span className="text-sm font-semibold">
                              {product.regulated
                                ? "Not for sale"
                                : formatNaira(product.priceMinor)}
                            </span>
                            <Button
                              type="button"
                              className="min-h-9 px-3"
                              disabled={!canOrder}
                              onClick={() => addProduct(product)}
                            >
                              {product.regulated
                                ? "Ordering disabled"
                                : product.available
                                  ? "Add"
                                  : "Unavailable"}
                            </Button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-3 rounded-xl border border-dashed border-border bg-surface p-5 text-sm text-text-muted">
                  No products listed in this category today.
                </p>
              )}
            </section>
          );
        })}
      </div>

      <section
        className="mt-8 rounded-2xl border border-border bg-surface p-4 sm:p-5"
        aria-labelledby="prescription-heading"
      >
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-brand-soft text-action">
            <FileCheck2 className="size-5" aria-hidden />
          </span>
          <div>
            <h2 id="prescription-heading" className="font-semibold">
              Prescription review preview
            </h2>
            <p className="mt-1 text-sm leading-6 text-text-muted">
              Prepare a file for a future pharmacist verification flow. The file
              stays on this device in this UI preview and is not uploaded,
              transferred or used to place an order.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-medium hover:bg-surface-subtle">
            <Upload className="size-4" aria-hidden /> Choose prescription
            <input
              type="file"
              accept="image/*,.pdf"
              className="sr-only"
              onChange={(event) => {
                setPrescriptionName(event.target.files?.[0]?.name ?? "");
                setPreparedForReview(false);
              }}
            />
          </label>
          {prescriptionName ? (
            <span className="min-w-0 truncate text-sm text-text-muted">
              Selected locally: {prescriptionName}
            </span>
          ) : (
            <span className="text-sm text-text-muted">
              PDF or image · no file selected
            </span>
          )}
          <Button
            type="button"
            variant="secondary"
            disabled={!prescriptionName}
            onClick={() => setPreparedForReview(true)}
            className="sm:ml-auto"
          >
            Prepare for review
          </Button>
        </div>
        {preparedForReview && (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 text-sm text-success"
          >
            <CheckCircle2 className="size-4" aria-hidden /> Ready for future
            pharmacist review. No data was sent and ordering remains disabled.
          </p>
        )}
      </section>

      {cartCount > 0 && (
        <Link
          href={routes.cart}
          className="fixed inset-x-4 bottom-18 z-30 flex min-h-14 items-center justify-between rounded-xl bg-action px-5 text-sm font-medium text-on-action shadow-lg lg:left-auto lg:right-8 lg:w-80"
        >
          <span className="flex items-center gap-2">
            <ShoppingBag className="size-4" aria-hidden /> Cart · {cartCount}
          </span>
          <span>{formatNaira(cartSubtotalMinor)}</span>
        </Link>
      )}
    </BuyerPage>
  );
}
