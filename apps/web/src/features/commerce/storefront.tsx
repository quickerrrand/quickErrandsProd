"use client";

import {
  Clock3,
  Info,
  MessageCircle,
  Minus,
  PackageCheck,
  Plus,
  ShoppingBag,
  Star,
  Truck,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { Button, ButtonLink } from "@/components/ui/button";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import type { Product, Vendor } from "./catalog";

export function Storefront({
  vendor: initialVendor,
  origin,
}: {
  vendor: Vendor;
  origin?: string;
}) {
  const vendor = initialVendor;

  const { state, addCartItem, setCartQuantity, cartSubtotalMinor, cartCount } =
    useBuyerDemo();
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<Product | null>(null);
  const [selectedVariant, setSelectedVariant] = useState("");
  const [selectedAddOns, setSelectedAddOns] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const isKitchen = vendor.kind === "food";
  const inquiryLabel = isKitchen ? "Ask Kitchen" : "Ask Store";
  const businessLabel = isKitchen ? "kitchen" : "store";
  const categories = [
    ...new Set(vendor.products.map((product) => product.category)),
  ];
  const targetVendorKey = vendor.slug || vendor.id;
  const conversationId = `inquiry-${targetVendorKey}`;
  const inquiryHref = `${routes.messages}?conversation=${conversationId}&vendorId=${encodeURIComponent(targetVendorKey)}&vendorName=${encodeURIComponent(vendor.name)}&vendorKind=${encodeURIComponent(vendor.kind || "store")}`;
  const ownCart = state.cart.filter((item) => item.vendorId === vendor.id);
  const openProduct = (product: Product) => {
    setSelected(product);
    setSelectedVariant("");
    setSelectedAddOns([]);
    dialog.current?.showModal();
  };
  const add = (product: Product, choices: string[] = []) => {
    const allOptions = [
      ...(product.variants ?? []),
      ...(product.addOns ?? product.options ?? []),
    ];
    const matchedOptions = allOptions.filter((option) =>
      choices.includes(option.name),
    );
    const optionTotal =
      matchedOptions.reduce((total, option) => total + option.priceMinor, 0) ?? 0;
    const optionsDetails = matchedOptions.map((opt) => ({
      name: opt.name,
      priceDeltaKobo: opt.priceMinor,
    }));
    const otherVendor = state.cart.find((item) => item.vendorId !== vendor.id);
    if (
      otherVendor &&
      !window.confirm(
        `Replace your cart? Your cart has items from ${otherVendor.vendorName}. Adding this item will remove them.`,
      )
    ) {
      return;
    }
    addCartItem({
      id: `${product.id}-${choices.join("-") || "standard"}`,
      productId: product.id,
      vendorId: vendor.id,
      vendorName: vendor.name,
      name: product.name,
      image: product.image,
      unitPriceMinor: product.priceMinor + optionTotal,
      quantity: 1,
      options: choices,
      optionIds: matchedOptions.flatMap((option) => (option.id ? [option.id] : [])),
      optionsDetails,
      service: vendor.kind === "food" ? "food" : "grocery",
    });
    setNotice(`${product.name} added to cart.`);
    dialog.current?.close();
    setSelectedVariant("");
    setSelectedAddOns([]);
  };
  return (
    <BuyerPage
      title={vendor.name}
      description={vendor.description}
      backHref={
        origin === "home"
          ? routes.home
          : vendor.kind === "food"
            ? routes.food
            : routes.groceries
      }
      backLabel={
        origin === "home"
          ? "Home"
          : vendor.kind === "food"
            ? "Food & Drinks"
            : "Groceries & Shops"
      }
    >
      <p className="sr-only" role="status" aria-live="polite">
        {notice}
      </p>
      <section className="grid gap-3 lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,.7fr)]">
        <div className="relative h-40 overflow-hidden rounded-2xl border border-border bg-surface-subtle sm:h-52 lg:h-full lg:min-h-64">
          {vendor.image && (
            <Image
              src={vendor.image}
              alt={`${vendor.name} storefront`}
              fill
              className="object-cover"
              sizes="(min-width: 1024px) 65vw, 100vw"
              priority
            />
          )}
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <p className="text-[11px] font-semibold tracking-[0.1em] text-action uppercase sm:text-xs">
            {vendor.category}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] sm:text-sm">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${vendor.status === "Open" ? "bg-success-soft text-success" : vendor.status === "Busy" ? "bg-warning-soft text-warning" : "bg-surface-subtle text-text-muted"}`}
            >
              <span className="size-2 rounded-full bg-current" />
              {vendor.status}
            </span>
            {vendor.rating ? (
              <span className="flex items-center gap-1 text-text">
                <Star className="size-4 fill-star text-star" aria-hidden="true" />
                <span className="sr-only">Rating </span>
                {vendor.rating}
              </span>
            ) : null}
            {(vendor.hoursToday ?? vendor.eta) && (
              <span className="flex items-center gap-1.5 text-text-muted">
                <Clock3 className="size-4" aria-hidden="true" />
                {vendor.hoursToday ?? vendor.eta}
              </span>
            )}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-[13px] text-text-muted sm:text-sm">
            <span className="flex items-center gap-2">
              <PackageCheck className="size-4 text-text" />
              Pickup available
            </span>
            <span className="flex items-center gap-2 border-l border-border pl-3">
              <Truck className="size-4 text-text" />
              {vendor.deliveryMinor ? `Delivery ${formatNaira(vendor.deliveryMinor)}` : "Delivery fee at checkout"}
            </span>
          </div>
          <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-text-muted sm:text-[13px]">
            <Info className="mt-0.5 size-4 shrink-0" />
            Prices and availability are confirmed by the {businessLabel} before
            payment authorization.
          </p>
        </div>
      </section>
      <section className="mt-3 flex flex-col gap-3 rounded-xl border border-border bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-action-soft text-action">
            <MessageCircle className="size-4" />
          </span>
          <div>
            {!isKitchen && (
              <p className="text-sm font-medium text-text">
                Can&apos;t find an item?
              </p>
            )}
            <p
              className={`${isKitchen ? "text-sm text-text" : "mt-0.5 text-xs leading-5 text-text-muted sm:text-[13px]"}`}
            >
              {isKitchen
                ? "Ask about availability or an unlisted dish."
                : "Ask the shop. A price-bearing answer becomes an expiring quote you can approve."}
            </p>
          </div>
        </div>
        <ButtonLink
          href={inquiryHref}
          variant="secondary"
          className="w-full shrink-0 sm:w-auto"
        >
          {inquiryLabel}
        </ButtonLink>
      </section>
      {vendor.products.length ? (
        <>
          <nav
            aria-label="Menu categories"
            className="sticky top-[68px] z-20 -mx-4 mt-4 overflow-x-auto border-y border-border bg-canvas/95 px-4 py-2 [-ms-overflow-style:none] [scrollbar-width:none] sm:mx-0 sm:rounded-xl sm:border sm:py-2.5 [&::-webkit-scrollbar]:hidden"
          >
            <div className="flex gap-2">
              {categories.map((category) => (
                <a
                  key={category}
                  href={`#${category.toLowerCase().replaceAll(" ", "-")}`}
                  className="shrink-0 rounded-full border border-border bg-surface px-3 py-1.5 text-[13px] hover:border-border-strong sm:px-4 sm:py-2 sm:text-sm"
                >
                  {category}
                </a>
              ))}
            </div>
          </nav>
          <div className="mb-8 mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-6 sm:space-y-8">
              {categories.map((category) => (
                <section
                  key={category}
                  id={category.toLowerCase().replaceAll(" ", "-")}
                  className="scroll-mt-36"
                >
                  <h2 className="mb-2.5 text-base font-semibold sm:mb-3 sm:text-lg">
                    {category}
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {vendor.products
                      .filter((product) => product.category === category)
                      .map((product) => (
                        <article
                          key={product.id}
                          className="flex min-h-28 overflow-hidden rounded-xl border border-border bg-surface sm:min-h-36 sm:rounded-2xl"
                        >
                          <div className="relative w-24 shrink-0 bg-surface-subtle sm:w-36">
                            {product.image && (
                              <Image
                                src={product.image}
                                alt={`Photo of ${product.name}`}
                                fill
                                className="object-cover"
                                sizes="144px"
                              />
                            )}
                          </div>
                          <div className="flex min-w-0 flex-1 flex-col p-3 sm:p-4">
                            <h3 className="text-sm font-medium sm:text-base sm:font-semibold">
                              {product.name}
                            </h3>
                            <p className="mt-1 line-clamp-2 text-xs leading-4 text-text-muted sm:text-sm sm:leading-5">
                              {product.description}
                            </p>
                            <div className="mt-auto flex items-end justify-between gap-2 pt-2 sm:gap-3 sm:pt-3">
                              <span className="text-[13px] font-semibold sm:text-sm">
                                {formatNaira(product.priceMinor)}
                              </span>
                              <Button
                                className="min-h-9 px-3 text-[13px] sm:text-sm"
                                onClick={() =>
                                  (product.variants?.length ?? 0) +
                                    (product.addOns?.length ??
                                      product.options?.length ??
                                      0) >
                                  0
                                    ? openProduct(product)
                                    : add(product)
                                }
                                disabled={vendor.status === "Closed" || product.available === false}
                                aria-label={`Add ${product.name}`}
                              >
                                {product.available === false ? "Sold out" : "Add"}
                              </Button>
                            </div>
                          </div>
                        </article>
                      ))}
                  </div>
                </section>
              ))}
            </div>
            <CartSummary
              items={ownCart}
              subtotal={cartSubtotalMinor}
              onQuantity={setCartQuantity}
            />
          </div>
        </>
      ) : (
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
          <p className="font-medium">This store is updating its catalog.</p>
          <p className="mt-1 text-sm text-text-muted">
            Ask the {businessLabel} about an item and receive a structured
            quote.
          </p>
          <ButtonLink
            href={inquiryHref}
            className="mt-4"
          >
            {inquiryLabel}
          </ButtonLink>
        </div>
      )}
      {cartCount > 0 && (
        <Link
          href={routes.cart}
          className="fixed inset-x-4 bottom-18 z-30 flex min-h-14 items-center justify-between rounded-xl bg-action px-5 text-sm font-medium text-on-action shadow-lg lg:hidden"
        >
          <span>
            View cart · {cartCount} item{cartCount === 1 ? "" : "s"}
          </span>
          <span>{formatNaira(cartSubtotalMinor)}</span>
        </Link>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="customization-title"
        onClose={() => setSelected(null)}
        className="m-auto w-[min(92vw,520px)] rounded-2xl border border-border bg-surface p-0 text-text shadow-2xl backdrop:bg-text/35"
      >
        <form method="dialog">
          <div className="flex items-center justify-between border-b border-border p-4 sm:p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-action">
                Customize item
              </p>
              <h2
                id="customization-title"
                className="mt-1 text-lg font-semibold sm:text-xl"
              >
                {selected?.name}
              </h2>
            </div>
            <button
              aria-label="Close customization"
              className="rounded-full p-2 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <div className="p-4 sm:p-5">
            {selected?.variants?.length ? (
              <fieldset>
                <legend className="font-medium">
                  Choose a size or serving
                </legend>
                <div className="mt-3 space-y-2">
                  {selected.variants.map((option) => (
                    <label
                      key={option.name}
                      className="flex cursor-pointer items-center justify-between rounded-xl border border-border p-3 sm:p-4"
                    >
                      <span>
                        <span className="text-sm font-medium">
                          {option.name}
                        </span>
                        <span className="ml-2 text-sm text-text-muted">
                          {option.priceMinor
                            ? `+${formatNaira(option.priceMinor)}`
                            : "Included"}
                        </span>
                      </span>
                      <input
                        type="radio"
                        name="variant"
                        required
                        checked={selectedVariant === option.name}
                        onChange={() => setSelectedVariant(option.name)}
                        className="size-5 accent-action"
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}
            {(() => {
              const rawAddOns = selected?.addOns ?? selected?.options ?? [];
              const uniqueAddOns = Array.from(
                new Map(rawAddOns.map((opt) => [opt.name, opt])).values(),
              );
              if (!uniqueAddOns.length) return null;
              return (
                <fieldset className={selected?.variants?.length ? "mt-5" : ""}>
                  <legend className="font-medium">Choose optional add-ons</legend>
                  <div className="mt-3 space-y-2">
                    {uniqueAddOns.map((option) => (
                      <label
                        key={option.name}
                        className="flex cursor-pointer items-center justify-between rounded-xl border border-border p-3 sm:p-4"
                      >
                        <span>
                          <span className="text-sm font-medium">
                            {option.name}
                          </span>
                          <span className="ml-2 text-sm text-text-muted">
                            +{formatNaira(option.priceMinor)}
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          checked={selectedAddOns.includes(option.name)}
                          onChange={(event) =>
                            setSelectedAddOns((current) =>
                              event.target.checked
                                ? [...current, option.name]
                                : current.filter(
                                    (name) => name !== option.name,
                                  ),
                            )
                          }
                          className="size-5 accent-action"
                        />
                      </label>
                    ))}
                  </div>
                </fieldset>
              );
            })()}
            <Button
              type="button"
              className="mt-5 w-full"
              disabled={Boolean(selected?.variants?.length && !selectedVariant)}
              onClick={() =>
                selected &&
                add(
                  selected,
                  [selectedVariant, ...selectedAddOns].filter(Boolean),
                )
              }
            >
              Add to cart ·{" "}
              {selected &&
                formatNaira(
                  selected.priceMinor +
                    ([
                      ...(selected.variants ?? []),
                      ...(selected.addOns ?? selected.options ?? []),
                    ]
                      .filter((item) =>
                        [selectedVariant, ...selectedAddOns].includes(
                          item.name,
                        ),
                      )
                      .reduce((sum, item) => sum + item.priceMinor, 0) ?? 0),
                )}
            </Button>
          </div>
        </form>
      </dialog>
    </BuyerPage>
  );
}

function CartSummary({
  items,
  subtotal,
  onQuantity,
}: {
  items: ReturnType<typeof useBuyerDemo>["state"]["cart"];
  subtotal: number;
  onQuantity: (id: string, quantity: number) => void;
}) {
  return (
    <aside className="sticky top-36 hidden rounded-2xl border border-border bg-surface p-5 shadow-[var(--shadow-card)] lg:block">
      <div className="flex items-center gap-2">
        <ShoppingBag className="size-5 text-action" />
        <h2 className="text-lg font-semibold">Your cart</h2>
      </div>
      {items.length ? (
        <>
          <div className="mt-4 space-y-4">
            {items.map((item) => (
              <div key={item.id} className="border-b border-border pb-4">
                <div className="flex justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{item.name}</p>
                    {item.options.length > 0 && (
                      <p className="mt-1 text-xs text-text-muted">
                        {item.options.join(", ")}
                      </p>
                    )}
                  </div>
                  <span className="text-sm">
                    {formatNaira(item.unitPriceMinor * item.quantity)}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    aria-label={`Remove one ${item.name}`}
                    onClick={() => onQuantity(item.id, item.quantity - 1)}
                    className="rounded-lg border border-border p-1"
                  >
                    <Minus className="size-4" />
                  </button>
                  <span className="min-w-5 text-center text-sm">
                    {item.quantity}
                  </span>
                  <button
                    aria-label={`Add one ${item.name}`}
                    onClick={() => onQuantity(item.id, item.quantity + 1)}
                    className="rounded-lg border border-border p-1"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-between pt-4 text-sm font-semibold">
            <span>Items (catalog prices)</span>
            <span>{formatNaira(subtotal)}</span>
          </div>
          <p className="pb-4 pt-1 text-xs text-text-muted">Delivery, fees and total are confirmed in your cart.</p>
          <ButtonLink href={routes.cart} className="w-full">
            View cart
          </ButtonLink>
        </>
      ) : (
        <p className="mt-4 text-sm leading-6 text-text-muted">
          Add an item to start your order.
        </p>
      )}
    </aside>
  );
}
