'use client';

import { useState, useMemo, useEffect } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Construction,
  Flame,
  ShieldCheck,
  Shirt,
  MapPin,
  CheckCircle2,
  Plus,
  Minus,
  ShoppingCart,
  Truck,
  ArrowRight,
  Info,
  Camera,
  X,
} from "lucide-react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { Button, ButtonLink } from "@/components/ui/button";
import { routes } from "@/lib/routes";
import { formatNaira } from "@/lib/buyer/format";
import { imageKitApi } from "@/lib/api/imagekit.api";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { InteractiveCampusMap } from "@/components/maps/interactive-campus-map";
import {
  ABU_LANDMARKS,
  buildRoutePreview,
  formatDistance,
} from "@/lib/location/abu-landmarks";

const RATE_PER_KG_KOBO = 130000; // ₦1,300 per kg on ABU campus

const GAS_PROVIDERS = [
  {
    id: "samaru-gas",
    name: "Samaru Gas Station Refill",
    campus: "Samaru Campus",
    zone: "Samaru" as const,
    location: "Samaru Outskirts · Certified Depository",
    coordinates: { lat: 11.1460, lng: 7.6450 },
    verified: true,
    safetyStatus: "Admin Verified Depository",
  },
  {
    id: "abu-gas-depot-samaru",
    name: "ABU Energy & Cooking Gas Refill Station",
    campus: "Samaru Campus",
    zone: "Samaru" as const,
    location: "Beside Samaru Main Gate / Energy Services",
    coordinates: { lat: 11.1435, lng: 7.6470 },
    verified: true,
    safetyStatus: "Certified Depository",
  },
  {
    id: "kongo-gas-depot",
    name: "Zaria Gas Depot",
    campus: "Kongo Campus",
    zone: "Kongo" as const,
    location: "Tudun Wada / Kongo Axis",
    coordinates: { lat: 11.0800, lng: 7.7150 },
    verified: true,
    safetyStatus: "Certified Depository",
  },
];

const CYLINDER_SIZES = [
  {
    id: "cyl-3kg",
    size: "3kg",
    label: "3 kg Cylinder",
    capacityKg: 3,
    description: "Single-burner camping cylinder",
    presets: [1, 2, 3],
  },
  {
    id: "cyl-6kg",
    size: "6kg",
    label: "6 kg Cylinder",
    capacityKg: 6,
    description: "Standard student room size with burner",
    popular: true,
    presets: [2, 3, 4, 6],
  },
  {
    id: "cyl-12kg",
    size: "12.5kg",
    label: "12.5 kg Cylinder",
    capacityKg: 12.5,
    description: "Full-size domestic kitchen cylinder",
    presets: [3, 5, 8, 12.5],
  },
  {
    id: "cyl-25kg",
    size: "25kg",
    label: "25 kg Cylinder",
    capacityKg: 25,
    description: "Large shared flat cylinder",
    presets: [5, 10, 15, 25],
  },
  {
    id: "cyl-50kg",
    size: "50kg",
    label: "50 kg Cylinder",
    capacityKg: 50,
    description: "Commercial / hall bulk refill",
    presets: [10, 20, 30, 50],
  },
];

export function GatedServicePage({ service }: { service: "gas" | "laundry" }) {
  const router = useRouter();
  const { addCartItem } = useBuyerDemo();
  const isGas = service === "gas";
  const Icon = isGas ? Flame : Shirt;

  const [selectedStationId, setSelectedStationId] = useState(GAS_PROVIDERS[0].id);
  const [selectedSize, setSelectedSize] = useState("6kg");
  const [refillKg, setRefillKg] = useState(3);
  const [selectedHostel, setSelectedHostel] = useState("Suleiman Hall");
  const [roomNumber, setRoomNumber] = useState("");
  const [cylinderNote, setCylinderNote] = useState("");
  const [cylinderPhotoFile, setCylinderPhotoFile] = useState<File | null>(null);
  const [cylinderPhotoPreviewUrl, setCylinderPhotoPreviewUrl] = useState("");
  const [addedNotice, setAddedNotice] = useState("");

  useEffect(() => {
    if (!cylinderPhotoPreviewUrl) return;
    return () => {
      if (typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(cylinderPhotoPreviewUrl);
      }
    };
  }, [cylinderPhotoPreviewUrl]);

  const selectedStation =
    GAS_PROVIDERS.find((s) => s.id === selectedStationId) || GAS_PROVIDERS[0];

  const selectedCylinder =
    CYLINDER_SIZES.find((c) => c.size === selectedSize) || CYLINDER_SIZES[1];

  const onSelectCylinder = (size: string) => {
    setSelectedSize(size);
    const cyl = CYLINDER_SIZES.find((c) => c.size === size);
    if (cyl && refillKg > cyl.capacityKg) {
      setRefillKg(cyl.capacityKg);
    }
  };

  const refillSubtotalKobo = Math.round(refillKg * RATE_PER_KG_KOBO);
  const transportFeeKobo = 70000;
  const estimatedTotalKobo = refillSubtotalKobo + transportFeeKobo;

  const hostelLandmark = useMemo(() => {
    return (
      ABU_LANDMARKS.find((lm) => lm.name.toLowerCase().includes(selectedHostel.toLowerCase())) ||
      ABU_LANDMARKS.find((lm) => lm.id === "suleiman-hall")!
    );
  }, [selectedHostel]);

  const gasRoute = useMemo(() => {
    return buildRoutePreview(
      hostelLandmark.coordinates,
      selectedStation.coordinates,
      `Cylinder Pickup (${hostelLandmark.name})`,
      selectedStation.name
    );
  }, [hostelLandmark, selectedStation]);

  const handleOrder = (goToCheckout = false) => {
    addCartItem({
      id: `gas-${selectedStation.id}-${selectedCylinder.size}-${refillKg}kg`,
      productId: `gas-${selectedCylinder.size}-${refillKg}kg`,
      vendorId: selectedStation.id,
      vendorName: selectedStation.name,
      name: `${refillKg} kg Gas Refill (${selectedCylinder.size} Cylinder)`,
      image: cylinderPhotoPreviewUrl || "/images/food-placeholder.png",
      unitPriceMinor: refillSubtotalKobo,
      quantity: 1,
      options: [
        `Refill Amount: ${refillKg} kg`,
        `Cylinder Capacity: ${selectedCylinder.size}`,
        `Hostel: ${selectedHostel}`,
        roomNumber.trim() ? `Room: ${roomNumber.trim()}` : "",
        cylinderNote.trim() ? `Cylinder: ${cylinderNote.trim()}` : "",
        cylinderPhotoFile ? `Photo: ${cylinderPhotoFile.name}` : "",
      ].filter(Boolean),
      service: "gas",
      deliveryEligible: true,
    });

    if (goToCheckout) {
      router.push(routes.checkout);
    } else {
      setAddedNotice(`${refillKg} kg Refill (${selectedCylinder.size} cylinder) added to cart.`);
      setTimeout(() => setAddedNotice(""), 4500);
    }
  };

  return (
    <BuyerPage
      eyebrow={isGas ? "Campus energy service" : "Later phase"}
      title={isGas ? "Cooking gas refill" : "Laundry & dry cleaning"}
      description={
        isGas
          ? "Flexible per-kg refilling at certified campus depots with doorstep cylinder collection and safe return."
          : "Collection, cleaning and return delivery are planned after the core campus services are proven."
      }
    >
      <section className="mx-auto mt-6 max-w-3xl rounded-card border border-border bg-surface p-6 shadow-card sm:p-8">
        <div className="text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-surface-brand-soft text-action">
            <Icon className="size-7" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-xl font-semibold">
            {isGas
              ? "Order Cooking Gas Refill"
              : "Coming after the public MVP"}
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-text-muted">
            {isGas
              ? "Select your cylinder size and specify how many kilograms you want to refill. A certified courier collects your cylinder, refills the exact weight at the approved station, and returns it safely."
              : "The future workflow will support provider selection, collection, cleaning status and return delivery without changing the shared order infrastructure."}
          </p>
        </div>

        {isGas ? (
          <div className="mt-6 border-t border-border pt-6 space-y-6 text-left">
            {addedNotice && (
              <div className="flex items-center justify-between rounded-xl border border-success/30 bg-success-soft p-3.5 text-sm text-text">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-5 text-success shrink-0" />
                  <span>{addedNotice}</span>
                </div>
                <ButtonLink href={routes.cart} variant="secondary" className="text-xs min-h-8 px-3">
                  View Cart
                </ButtonLink>
              </div>
            )}

            {/* Step 1: Select Verified Gas Provider */}
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-text-muted mb-2 flex items-center gap-1.5">
                <MapPin className="size-3.5 text-action" />
                1. Select Certified Gas Provider
              </label>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {GAS_PROVIDERS.map((station) => (
                  <button
                    key={station.id}
                    type="button"
                    onClick={() => setSelectedStationId(station.id)}
                    className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                      selectedStationId === station.id
                        ? "border-action bg-surface-brand-soft shadow-xs ring-1 ring-action/30"
                        : "border-border bg-surface hover:bg-surface-subtle"
                    }`}
                  >
                    <div>
                      <span className="text-[10px] bg-success-soft text-success px-2 py-0.5 rounded-full font-semibold">
                        {station.safetyStatus}
                      </span>
                      <h4 className="mt-2 text-sm font-semibold text-text leading-tight">{station.name}</h4>
                    </div>
                    <p className="mt-2 text-xs text-text-muted">{station.location}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Step 2: Cylinder Size (What student owns) */}
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-text-muted mb-2 flex items-center gap-1.5">
                <Flame className="size-3.5 text-action" />
                2. What Cylinder Size Do You Own?
              </label>
              <div className="mt-2 grid gap-2.5 sm:grid-cols-3 md:grid-cols-5">
                {CYLINDER_SIZES.map((cyl) => (
                  <button
                    key={cyl.size}
                    type="button"
                    onClick={() => onSelectCylinder(cyl.size)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      selectedSize === cyl.size
                        ? "border-action bg-surface-brand-soft ring-1 ring-action/30"
                        : "border-border bg-surface hover:bg-surface-subtle"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm text-text">{cyl.size}</span>
                      {cyl.popular && (
                        <span className="text-[9px] bg-action/10 text-action px-1.5 py-0.2 rounded font-medium">
                          Popular
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-text-muted leading-tight">{cyl.description}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Step 3: Desired Refill Quantity (in kg) */}
            <div className="rounded-xl border border-action/20 bg-surface-brand-soft/40 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <label className="text-xs font-semibold uppercase tracking-wider text-text flex items-center gap-1.5">
                    <Flame className="size-3.5 text-action" />
                    3. How Many Kilograms Do You Want To Refill?
                  </label>
                  <p className="text-xs text-text-muted mt-0.5">
                    Buy any amount up to your cylinder’s {selectedCylinder.capacityKg} kg capacity (@ {formatNaira(RATE_PER_KG_KOBO)}/kg).
                  </p>
                </div>
                <div className="inline-flex items-center rounded-xl border border-border bg-surface p-1 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setRefillKg(Math.max(1, refillKg - 1))}
                    disabled={refillKg <= 1}
                    className="p-2 text-text-muted hover:text-text disabled:opacity-30 rounded-lg hover:bg-surface-subtle transition-all"
                    aria-label="Decrease kg"
                  >
                    <Minus className="size-4" />
                  </button>
                  <span className="min-w-16 text-center text-sm font-bold text-text">
                    {refillKg} kg
                  </span>
                  <button
                    type="button"
                    onClick={() => setRefillKg(Math.min(selectedCylinder.capacityKg, refillKg + 1))}
                    disabled={refillKg >= selectedCylinder.capacityKg}
                    className="p-2 text-text-muted hover:text-text disabled:opacity-30 rounded-lg hover:bg-surface-subtle transition-all"
                    aria-label="Increase kg"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
              </div>

              {/* Quick Preset Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border/60">
                <span className="text-xs text-text-muted font-medium">Quick presets:</span>
                {selectedCylinder.presets.map((kg) => {
                  const isFull = kg === selectedCylinder.capacityKg;
                  const isCurrent = refillKg === kg;
                  return (
                    <button
                      key={kg}
                      type="button"
                      onClick={() => setRefillKg(kg)}
                      className={`px-3 py-1 text-xs rounded-lg font-medium transition-all ${
                        isCurrent
                          ? "bg-action text-white shadow-xs"
                          : "border border-border bg-surface text-text hover:bg-surface-subtle"
                      }`}
                    >
                      {isFull ? `Full (${kg} kg)` : `${kg} kg`}
                    </button>
                  );
                })}
              </div>

              {/* Live Cost Subtotal for Gas */}
              <div className="flex items-center justify-between text-xs pt-1 text-text-muted">
                <span className="flex items-center gap-1 text-text font-medium">
                  <Info className="size-3.5 text-action" />
                  {refillKg} kg × {formatNaira(RATE_PER_KG_KOBO)}:
                </span>
                <span className="font-bold text-sm text-action">
                  {formatNaira(refillSubtotalKobo)}
                </span>
              </div>
            </div>

            {/* Step 4: Cylinder Identification & Photo */}
            <div className="space-y-3">
              <label className="text-xs font-semibold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
                <Camera className="size-3.5 text-action" />
                4. Cylinder Identification (Optional)
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="cylinder-note" className="block text-xs font-medium text-text-muted mb-1.5">
                    Color / Brand / Markings
                  </label>
                  <input
                    id="cylinder-note"
                    type="text"
                    placeholder="e.g. Blue Total cylinder, black burner head"
                    value={cylinderNote}
                    onChange={(e) => setCylinderNote(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-surface border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-action/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-text-muted mb-1.5">
                    Snap / Upload Cylinder Photo
                  </label>
                  <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs hover:bg-surface-subtle transition-all">
                    <Camera className="size-4 text-action shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-text">
                      {cylinderPhotoFile ? cylinderPhotoFile.name : "Add a photo of your cylinder (optional)"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={async (event) => {
                        const file = event.target.files?.[0] ?? null;
                        setCylinderPhotoFile(file);
                        if (!file) {
                          setCylinderPhotoPreviewUrl("");
                          return;
                        }
                        const localUrl =
                          typeof URL.createObjectURL === "function"
                            ? URL.createObjectURL(file)
                            : "";
                        setCylinderPhotoPreviewUrl(localUrl);

                        try {
                          const res = await imageKitApi.upload(file, {
                            fileName: file.name,
                            folder: "/quickerrand/gas-cylinders",
                            tags: ["gas", "cylinder"],
                          });
                          if (res?.url) {
                            setCylinderPhotoPreviewUrl(res.url);
                          }
                        } catch (uploadErr) {
                          console.warn("ImageKit cylinder photo notice:", uploadErr);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Photo Preview Card */}
              {cylinderPhotoFile && cylinderPhotoPreviewUrl && (
                <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-subtle p-3">
                  <Image
                    src={cylinderPhotoPreviewUrl}
                    alt="Cylinder photo preview"
                    width={56}
                    height={56}
                    unoptimized
                    className="size-14 rounded-lg object-cover border border-border shrink-0"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-semibold text-text truncate">{cylinderPhotoFile.name}</p>
                    <p className="text-text-muted mt-0.5">
                      Photo attached — courier will verify this exact cylinder at your hostel.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCylinderPhotoFile(null);
                      setCylinderPhotoPreviewUrl("");
                    }}
                    className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-danger px-2 py-1 rounded transition-colors"
                  >
                    <X className="size-3.5" />
                    Remove
                  </button>
                </div>
              )}
            </div>

            {/* Step 5: Campus Pickup & Return Location */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="cylinder-hostel" className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-1.5">
                  Pickup & Return Hostel
                </label>
                <select
                  id="cylinder-hostel"
                  value={selectedHostel}
                  onChange={(e) => setSelectedHostel(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-surface border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-action/20"
                >
                  <option value="Suleiman Hall">Suleiman Hall (Male Hostel)</option>
                  <option value="Danfodio Hall">Danfodio Hall (Postgraduate)</option>
                  <option value="Queen Amina Hall">Queen Amina Hall (Female Hostel)</option>
                  <option value="Ribadu Hall">Ribadu Hall (Female Hostel)</option>
                  <option value="ICSA / Ramat Hall">ICSA / Ramat Hall</option>
                  <option value="Aliko Dangote Hall">Aliko Dangote Hall</option>
                  <option value="Kongo Campus Hostels">Kongo Campus Hostels</option>
                </select>
              </div>
              <div>
                <label htmlFor="cylinder-room" className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-1.5">
                  Room / Block Details
                </label>
                <input
                  id="cylinder-room"
                  type="text"
                  placeholder="e.g. Block B, Room 14 (Ground Floor)"
                  value={roomNumber}
                  onChange={(e) => setRoomNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-surface border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-action/20"
                />
              </div>
            </div>

            {/* Route Map Preview */}
            <div className="space-y-2">
              <InteractiveCampusMap
                zone={selectedStation.zone}
                pickupCoords={hostelLandmark.coordinates}
                dropoffCoords={selectedStation.coordinates}
                route={gasRoute.polyline}
                routeInfo={gasRoute}
                interactiveMode="none"
                heightClass="h-[240px]"
              />
              <div className="flex flex-wrap items-center justify-between px-1 text-xs text-text-muted">
                <span>
                  Hostel: <strong className="text-text">{hostelLandmark.name}</strong>
                </span>
                <span>
                  Refill Station: <strong className="text-text">{selectedStation.name}</strong>
                </span>
                <span>
                  Distance: <strong className="text-action">{formatDistance(gasRoute.distanceMeters)}</strong> (~{gasRoute.estimatedMinutes} mins)
                </span>
              </div>
            </div>

            {/* Safety & Protocol Notice */}
            <div className="rounded-xl border border-action/20 bg-surface-brand-soft p-3.5 text-xs text-text-muted flex items-start gap-3">
              <ShieldCheck className="size-5 text-action shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-text">Trained Couriers & Precision Scale Dispensing</p>
                <p className="mt-0.5 leading-5">
                  Your cylinder is picked up, weighed empty, refilled with exactly {refillKg} kg at the certified depot, leak-checked, and safely returned to your hostel with security seal intact.
                </p>
              </div>
            </div>

            {/* Price Breakdown & Actions */}
            <div className="rounded-xl border border-border bg-surface-subtle p-4 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-muted">
                  Refill ({refillKg} kg @ {formatNaira(RATE_PER_KG_KOBO)}/kg):
                </span>
                <span className="font-medium text-text">{formatNaira(refillSubtotalKobo)}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-muted flex items-center gap-1.5">
                  <Truck className="size-3.5 text-action" /> Safe Transport Carrier Fee:
                </span>
                <span className="font-medium text-text">{formatNaira(transportFeeKobo)}</span>
              </div>
              <div className="pt-2 border-t border-border flex items-center justify-between">
                <span className="font-semibold text-base text-text">Estimated Total:</span>
                <span className="font-bold text-lg text-action">{formatNaira(estimatedTotalKobo)}</span>
              </div>

              <div className="mt-4 flex flex-col sm:flex-row gap-3 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1 min-h-11"
                  onClick={() => handleOrder(false)}
                >
                  <ShoppingCart className="size-4 mr-2" />
                  Add to Cart
                </Button>
                <Button
                  type="button"
                  className="flex-1 min-h-11"
                  onClick={() => handleOrder(true)}
                >
                  Proceed to Checkout
                  <ArrowRight className="size-4 ml-2" />
                </Button>
              </div>
            </div>
          </div>
        ) : (
          /* Laundry placeholder */
          <div className="mt-6 space-y-6">
            <div className="grid gap-3 rounded-xl bg-surface-subtle p-4 text-left text-sm sm:grid-cols-2">
              <p className="flex gap-2">
                <Construction className="size-5 shrink-0 text-action" />
                Provider workflow is being designed
              </p>
              <p className="flex gap-2">
                <ShieldCheck className="size-5 shrink-0 text-action" />
                Shared payments and tracking later
              </p>
            </div>
            <div className="mt-7 text-center">
              <ButtonLink href={routes.home} variant="secondary">
                Return home
              </ButtonLink>
            </div>
          </div>
        )}
      </section>
    </BuyerPage>
  );
}
