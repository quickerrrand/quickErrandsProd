"use client";

import {
  createElement,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from "react";
import {
  vendorApi,
  mapBackendOrderToVendorOrder,
  mapBackendCatalogItemToVendorProduct,
  type BackendVendorDto,
} from "@/lib/api/vendor.api";
import type {
  VendorBusiness,
  VendorBusinessProfile,
  VendorBusinessType,
  VendorCapabilities,
  VendorCategory,
  VendorDocument,
  VendorInquiry,
  VendorOrder,
  VendorProduct,
  VendorProductStatus,
  VendorQuote,
  VendorRole,
  VendorSettings,
  VendorStaffMember,
  VendorStoreStatus,
  VendorNotification,
  VendorWorkspaceState,
} from "./vendor-types";

const days = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const image = (name: string) => `/images/catalog/${name}`;

function defaultHours() {
  return days.map((day, index) => ({
    day,
    enabled: index !== 6,
    open: index === 5 ? "10:00" : "08:00",
    close: index === 5 ? "18:00" : "20:00",
  }));
}

function capabilities(type: VendorBusinessType): VendorCapabilities {
  switch (type) {
    case "food":
      return {
        supportsCatalog: true,
        supportsQuotes: true,
        supportsScheduledOrders: true,
        supportsRunnerDelivery: true,
        requiresComplianceReview: false,
        allowsRestrictedProducts: false,
        workflow: "kitchen",
      };
    case "grocery":
      return {
        supportsCatalog: true,
        supportsQuotes: true,
        supportsScheduledOrders: true,
        supportsRunnerDelivery: true,
        requiresComplianceReview: false,
        allowsRestrictedProducts: false,
        workflow: "grocery",
      };
    case "pharmacy":
      return {
        supportsCatalog: true,
        supportsQuotes: true,
        supportsScheduledOrders: true,
        supportsRunnerDelivery: true,
        requiresComplianceReview: true,
        allowsRestrictedProducts: false,
        workflow: "pharmacy",
      };
    case "gas":
      return {
        supportsCatalog: true,
        supportsQuotes: true,
        supportsScheduledOrders: true,
        supportsRunnerDelivery: false,
        requiresComplianceReview: true,
        allowsRestrictedProducts: true,
        workflow: "gas",
      };
    case "laundry":
      return {
        supportsCatalog: false,
        supportsQuotes: false,
        supportsScheduledOrders: false,
        supportsRunnerDelivery: false,
        requiresComplianceReview: true,
        allowsRestrictedProducts: false,
        workflow: "laundry",
      };
  }
}

function businessTypeFor(category: string): VendorBusinessType {
  switch (category) {
    case "FOOD_AND_DRINKS":
      return "food";
    case "PHARMACY":
      return "pharmacy";
    case "COOKING_GAS":
      return "gas";
    case "GROCERIES_AND_SHOPS":
    default:
      return "grocery";
  }
}

function mapBackendHours(vendor: BackendVendorDto, fallback: VendorBusiness["hours"]) {
  if (!vendor.hours?.length) return fallback.map((hour) => ({ ...hour }));
  return days.map((day, index) => {
    // Backend uses Sunday = 0 while the workspace starts at Monday.
    const backendDay = (index + 1) % 7;
    const source = vendor.hours?.find((hour) => hour.dayOfWeek === backendDay);
    return {
      day,
      enabled: source ? !source.isClosed : false,
      open: source?.openTime?.slice(0, 5) || "08:00",
      close: source?.closeTime?.slice(0, 5) || "20:00",
    };
  });
}

export function mapOwnedVendor(vendor: BackendVendorDto): VendorBusiness {
  const type = businessTypeFor(vendor.category);
  return {
    id: vendor.id,
    type,
    status: vendor.isOpen ? "Open" : "Closed",
    categories: [],
    products: [],
    hours: mapBackendHours(vendor, days.map((day) => ({ day, enabled: false, open: "08:00", close: "20:00" }))),
    capabilities: capabilities(type),
    settings: {
      profile: {
        name: vendor.name,
        category: vendor.category.replaceAll("_", " "),
        description: vendor.description || "",
        address: vendor.addressText,
        phone: vendor.phone,
        email: "",
        logo: vendor.logoUrl || "/brand/quickerrand-icon.png",
        banner: vendor.bannerUrl || "/brand/quickerrand-icon.png",
      },
      verification: vendor.isVerified ? "verified" : "pending",
      documents: [],
      settlement: {
        bank: "",
        accountName: "",
        last4: "",
        cadence: "Weekly",
        status: "not connected",
      },
      staff: [],
      notifications: {
        orders: false,
        inquiries: false,
        messages: false,
        cancellations: false,
        settlements: false,
      },
      service: {
        pickup: false,
        delivery: false,
        inquiries: false,
        handlingNote: "",
      },
      security: { twoFactor: false, loginAlerts: false },
    },
  };
}

function noBusinessWorkspace(templates: VendorBusiness[]): VendorBusiness {
  const template = templates[0];
  return {
    ...template,
    id: "no-owned-business",
    status: "Closed",
    categories: [],
    products: [],
    hours: [],
    capabilities: {
      ...template.capabilities,
      supportsCatalog: false,
      supportsQuotes: false,
      supportsScheduledOrders: false,
      supportsRunnerDelivery: false,
    },
    settings: {
      ...template.settings,
      profile: {
        ...template.settings.profile,
        name: "No business registered",
        category: "Vendor workspace",
        description: "Register a business to begin receiving orders and managing operations.",
        address: "",
        phone: "",
        email: "",
        logo: "/brand/quickerrand-icon.png",
        banner: "/brand/quickerrand-icon.png",
      },
      verification: "pending",
      documents: [],
      staff: [],
      settlement: {
        bank: "",
        accountName: "",
        last4: "",
        cadence: "Weekly",
        status: "not connected",
      },
      notifications: {
        orders: false,
        inquiries: false,
        messages: false,
        cancellations: false,
        settlements: false,
      },
      service: {
        pickup: false,
        delivery: false,
        inquiries: false,
        handlingNote: "",
      },
      security: { twoFactor: false, loginAlerts: false },
    },
  };
}

function permissionsFor(role: VendorRole) {
  return {
    manageOrders:
      role === "Owner" || role === "Manager" || role === "Order Staff",
    manageCatalog:
      role === "Owner" || role === "Manager" || role === "Catalog Staff",
    viewEarnings:
      role === "Owner" || role === "Manager" || role === "Finance Staff",
    manageSettings: role === "Owner" || role === "Manager",
    manageStaff: role === "Owner",
  };
}

function settings(
  type: VendorBusinessType,
  profile: VendorBusinessProfile,
): VendorSettings {
  const gas = type === "gas";
  const laundry = type === "laundry";
  const compliancePending = laundry;
  return {
    profile,
    verification: compliancePending ? "pending" : "verified",
    documents: [
      {
        id: `${type}-record`,
        type: gas ? "Gas operating permit" : "Business registration",
        name: gas ? "Station permit review" : "Business registration record",
        expiry: "2027-12-31",
        status: compliancePending ? "pending" : "verified",
      },
    ],
    settlement: {
      bank:
        type === "food"
          ? "Zenith Bank"
          : type === "grocery"
            ? "GTCO"
            : type === "pharmacy"
              ? "Access Bank"
              : type === "gas"
                ? "FirstBank"
                : "Not connected",
      accountName: profile.name,
      last4:
        type === "food"
          ? "4421"
          : type === "grocery"
            ? "1782"
            : type === "pharmacy"
              ? "5064"
              : type === "gas"
                ? "8119"
                : "",
      cadence: "Weekly",
      status: laundry ? "not connected" : "verified",
    },
    staff: [
      {
        id: `${type}-owner`,
        name: "Business owner",
        email: "owner@quickerrand.test",
        role: "Owner",
        status: "Active",
      },
      ...(type === "food"
        ? [
            {
              id: "food-orders",
              name: "Halima Musa",
              email: "orders@mamattest.test",
              role: "Order Staff" as const,
              status: "Active" as const,
            },
          ]
        : []),
    ],
    notifications: {
      orders: true,
      inquiries: true,
      messages: true,
      cancellations: true,
      settlements: false,
    },
    service: {
      pickup: !gas,
      // Gas collection and refill can only be enabled by operations after specialist
      // compliance checks. A normal vendor setting must never expose it as delivery.
      delivery: !laundry && !gas,
      inquiries: true,
      ...(type === "food" ? { prepMinutes: 20 } : {}),
      handlingNote: gas
        ? "Gas collection, refill and return require approved specialist fulfilment."
        : type === "pharmacy"
          ? "Permitted OTC and wellness items only. Restricted products remain unavailable."
          : laundry
            ? "Laundry services are not active for public ordering yet."
            : "",
    },
    security: { twoFactor: false, loginAlerts: true },
  };
}

const businesses: VendorBusiness[] = [
  {
    id: "mamat",
    type: "food",
    status: "Open",
    categories: [
      { id: "rice", name: "Rice", status: "Active" },
      { id: "soups", name: "Soups", status: "Active" },
      { id: "quick-bites", name: "Quick Bites", status: "Active" },
      { id: "shawarma-wraps", name: "Shawarma & Wraps", status: "Active" },
      { id: "bread-bakery", name: "Bread & Bakery", status: "Active" },
      { id: "snacks", name: "Snacks & Pastries", status: "Active" },
      { id: "drinks", name: "Drinks", status: "Active" },
      {
        id: "ice-cream-desserts",
        name: "Ice Cream & Desserts",
        status: "Active",
      },
    ],
    products: [
      {
        id: "jollof",
        name: "Smoky jollof rice",
        description: "Smoky party-style rice, one portion",
        image: image("mamat-jollof.webp"),
        categoryId: "rice",
        priceMinor: 260000,
        status: "Available",
        variants: [
          { name: "Regular", priceMinor: 0, required: true },
          { name: "Large", priceMinor: 80000, required: true },
        ],
        addOns: [{ name: "Chicken", priceMinor: 120000 }],
      },
      {
        id: "fried-rice",
        name: "Fried rice",
        description: "Colourful rice with mixed vegetables",
        image: image("mamat-fried-rice-plain.webp"),
        categoryId: "rice",
        priceMinor: 280000,
        status: "Available",
        addOns: [{ name: "Chicken", priceMinor: 120000 }],
      },
      {
        id: "mackd-suya",
        name: "Suya MackD",
        description: "ABU-style loaded bread with suya, vegetables and sauce.",
        image: image("catalog-bread.webp"),
        categoryId: "quick-bites",
        priceMinor: 80000,
        status: "Available",
        variants: [
          { name: "Small", priceMinor: 0, required: true },
          { name: "Medium", priceMinor: 30000, required: true },
          { name: "Large", priceMinor: 70000, required: true },
        ],
        variantSelection: { required: true },
        addOns: [
          { name: "Extra suya", priceMinor: 40000 },
          { name: "Extra vegetables", priceMinor: 15000 },
          { name: "Extra sauce", priceMinor: 10000 },
        ],
        addOnSelection: { required: false, minSelections: 0, maxSelections: 3 },
        preparationMinutes: 12,
        mealPeriod: "All day",
      },
      {
        id: "zobo",
        name: "Chilled zobo",
        description: "Hibiscus drink, 50 cl",
        image: image("mamat-zobo.webp"),
        categoryId: "drinks",
        priceMinor: 70000,
        status: "Out of stock",
      },
    ],
    hours: defaultHours(),
    capabilities: capabilities("food"),
    settings: settings("food", {
      name: "MamaT Kitchen",
      category: "Nigerian meals",
      description: "Fresh campus meals, prepared with care.",
      address: "ABU Samaru, Zaria",
      phone: "+234 800 000 0000",
      email: "mamat@quickerrand.test",
      logo: image("mamat-jollof.webp"),
      banner: image("jollof-chicken.webp"),
    }),
  },
  {
    id: "samaru-provisions",
    type: "grocery",
    status: "Open",
    categories: [
      { id: "bakery", name: "Bakery", status: "Active" },
      { id: "pantry", name: "Pantry", status: "Active" },
      { id: "fresh", name: "Fresh", status: "Active" },
      { id: "beverages", name: "Beverages", status: "Active" },
    ],
    products: [
      {
        id: "bread",
        name: "Fresh bread",
        description: "One medium loaf",
        image: image("catalog-bread.webp"),
        categoryId: "bakery",
        priceMinor: 160000,
        status: "Available",
        brand: "Local bakery",
        size: "Medium loaf",
        stock: 18,
        lowStockThreshold: 6,
      },
      {
        id: "milk",
        name: "Powdered milk",
        description: "400 g tin",
        image: image("catalog-milk.webp"),
        categoryId: "pantry",
        priceMinor: 210000,
        status: "Available",
        brand: "Dano",
        size: "400 g",
        stock: 4,
        lowStockThreshold: 5,
      },
      {
        id: "eggs",
        name: "Eggs",
        description: "Pack of six",
        image: image("catalog-eggs.webp"),
        categoryId: "fresh",
        priceMinor: 180000,
        status: "Out of stock",
        brand: "Local farm",
        size: "6 eggs",
        stock: 0,
        lowStockThreshold: 4,
      },
      {
        id: "noodles",
        name: "Instant noodles",
        description: "Chicken flavour, pack of ten",
        image: image("catalog-noodles.webp"),
        categoryId: "pantry",
        priceMinor: 230000,
        status: "Available",
        brand: "Indomie",
        size: "10 packs",
        stock: 22,
        lowStockThreshold: 8,
      },
    ],
    hours: defaultHours(),
    capabilities: capabilities("grocery"),
    settings: settings("grocery", {
      name: "Samaru Provisions",
      category: "Groceries & provisions",
      description: "Everyday essentials for the campus community.",
      address: "ABU Samaru, Zaria",
      phone: "+234 800 000 0100",
      email: "samaru@quickerrand.test",
      logo: "/images/campus-grocery.webp",
      banner: "/images/campus-grocery.webp",
    }),
  },
  {
    id: "wellcare-pharmacy",
    type: "pharmacy",
    status: "Open",
    categories: [
      { id: "otc", name: "Permitted OTC", status: "Active" },
      { id: "first-aid", name: "First aid", status: "Active" },
      { id: "personal-care", name: "Personal care", status: "Active" },
      { id: "wellness", name: "Wellness", status: "Active" },
    ],
    products: [
      {
        id: "paracetamol",
        name: "Paracetamol 500 mg",
        description: "Permitted OTC pain relief",
        image: "/images/pharmacy/paracetamol.svg",
        categoryId: "otc",
        priceMinor: 85000,
        status: "Available",
        stock: 32,
        lowStockThreshold: 8,
        expiryDate: "2027-08-31",
      },
      {
        id: "first-aid-kit",
        name: "Compact first aid kit",
        description: "Essential wound-care supplies",
        image: "/images/pharmacy/first-aid.svg",
        categoryId: "first-aid",
        priceMinor: 350000,
        status: "Available",
        stock: 7,
        lowStockThreshold: 5,
      },
      {
        id: "hand-sanitiser",
        name: "Hand sanitiser",
        description: "Pocket-size personal care",
        image: "/images/pharmacy/wellcare-store.svg",
        categoryId: "personal-care",
        priceMinor: 60000,
        status: "Available",
        stock: 6,
        lowStockThreshold: 6,
        expiryDate: "2027-04-30",
      },
      {
        id: "restricted-medicine",
        name: "Restricted medicine",
        description: "Requires a professional compliance workflow",
        image: "/images/pharmacy/prescription.svg",
        categoryId: "otc",
        priceMinor: 0,
        status: "Hidden",
        restricted: true,
        regulated: true,
      },
    ],
    hours: defaultHours(),
    capabilities: capabilities("pharmacy"),
    settings: settings("pharmacy", {
      name: "WellCare Campus Pharmacy",
      category: "Pharmacy & wellness",
      description:
        "Verified campus pharmacy for permitted wellness and OTC products.",
      address: "ABU Samaru, Zaria",
      phone: "+234 800 000 0150",
      email: "wellcare@quickerrand.test",
      logo: "/images/pharmacy/wellcare-store.svg",
      banner: "/images/pharmacy/wellcare-store.svg",
    }),
  },
  {
    id: "safe-gas",
    type: "gas",
    status: "Open",
    categories: [{ id: "refills", name: "Refills", status: "Active" }],
    products: [
      {
        id: "cooking-gas",
        name: "Cooking gas refill",
        description: "Approved station refill service",
        image: "/images/gas-cylinder.svg",
        categoryId: "refills",
        priceMinor: 130000,
        status: "Available",
        cylinderSizes: ["3 kg", "6 kg", "12.5 kg"],
        pricePerKgMinor: 130000,
      },
    ],
    hours: defaultHours(),
    capabilities: capabilities("gas"),
    settings: settings("gas", {
      name: "SafeGas Station",
      category: "Cooking gas refill station",
      description: "Station-managed cooking gas refill enquiries.",
      address: "ABU Samaru, Zaria",
      phone: "+234 800 000 0200",
      email: "safegas@quickerrand.test",
      logo: "/images/gas-cylinder.svg",
      banner: "/images/gas-cylinder.svg",
    }),
  },
  {
    id: "neat-laundry",
    type: "laundry",
    status: "Paused",
    categories: [{ id: "wash", name: "Wash & dry", status: "Hidden" }],
    products: [],
    hours: defaultHours(),
    capabilities: capabilities("laundry"),
    settings: settings("laundry", {
      name: "Neat Laundry",
      category: "Laundry & dry cleaning",
      description: "Future laundry provider preview.",
      address: "ABU Samaru, Zaria",
      phone: "+234 800 000 0300",
      email: "laundry@quickerrand.test",
      logo: image("campus-corner.png"),
      banner: image("campus-corner.png"),
    }),
  },
];

const initialState: VendorWorkspaceState = {
  selectedBusinessId: "mamat",
  activeRole: "Owner",
  businesses,
  orders: [
    {
      id: "VO-24021",
      businessId: "mamat",
      service: "Food & Drinks",
      title: "Smoky jollof rice",
      buyerName: "Amina Yusuf",
      timing: "ASAP",
      totalMinor: 390000,
      payment: "Awaiting buyer payment",
      status: "Awaiting response",
      detail: "Grilled chicken · Extra pepper",
      placedAt: "2026-10-27T12:20:00.000Z",
      fulfillment: "QuickErrand delivery",
      fulfillmentReadiness: "awaiting_dispatch",
      checkoutMode: "manual",
    },
    {
      id: "VO-24008",
      businessId: "mamat",
      service: "Food & Drinks",
      title: "Fried rice",
      buyerName: "Daniel O.",
      timing: "ASAP",
      totalMinor: 280000,
      payment: "Payment confirmed",
      status: "Preparing",
      detail: "No add-ons",
      placedAt: "2026-10-27T11:40:00.000Z",
      fulfillment: "QuickErrand delivery",
      fulfillmentReadiness: "ready",
      checkoutMode: "express",
    },
    {
      id: "VO-24004",
      businessId: "samaru-provisions",
      service: "Groceries & Shops",
      title: "Fresh bread and powdered milk",
      buyerName: "Bello A.",
      timing: "Scheduled",
      scheduledWindow: "Today · 4:00–5:00 PM",
      totalMinor: 370000,
      payment: "Awaiting buyer payment",
      status: "Price revision requested",
      detail: "Buyer asked for a substitute milk brand",
      placedAt: "2026-10-27T10:15:00.000Z",
      fulfillment: "Pickup",
      fulfillmentReadiness: "ready",
      checkoutMode: "manual",
    },
    {
      id: "VO-24031",
      businessId: "samaru-provisions",
      service: "Groceries & Shops",
      title: "Pantry top-up",
      buyerName: "Fatima S.",
      timing: "ASAP",
      totalMinor: 440000,
      payment: "Payment confirmed",
      status: "Packing",
      detail: "Instant noodles × 1 · powdered milk × 1",
      placedAt: "2026-10-27T12:35:00.000Z",
      fulfillment: "QuickErrand delivery",
      fulfillmentReadiness: "ready",
      checkoutMode: "manual",
    },
    {
      id: "VO-24042",
      businessId: "wellcare-pharmacy",
      service: "Pharmacy & Wellness",
      title: "First-aid essentials",
      buyerName: "Tunde A.",
      timing: "ASAP",
      totalMinor: 435000,
      payment: "Awaiting buyer payment",
      status: "Awaiting response",
      detail: "Compact first aid kit · hand sanitiser",
      placedAt: "2026-10-27T13:10:00.000Z",
      fulfillment: "QuickErrand delivery",
      fulfillmentReadiness: "ready",
      checkoutMode: "manual",
    },
    {
      id: "VO-24056",
      businessId: "safe-gas",
      service: "Cooking Gas Refill",
      title: "6 kg cylinder refill",
      buyerName: "Maryam A.",
      timing: "Scheduled",
      scheduledWindow: "Today · 5:00–6:00 PM",
      totalMinor: 780000,
      payment: "Awaiting buyer payment",
      status: "Awaiting response",
      detail: "6 kg refill · 1 cylinder · safety seal requested",
      placedAt: "2026-10-27T12:50:00.000Z",
      fulfillment: "Approved provider delivery",
      fulfillmentReadiness: "specialist_review",
      checkoutMode: "manual",
    },
  ],
  inquiries: [
    {
      id: "VI-301",
      businessId: "mamat",
      buyerName: "Amina Yusuf",
      body: "Is pounded yam available this afternoon?",
      status: "Awaiting quote",
      createdAt: "2026-10-27T12:00:00.000Z",
    },
    {
      id: "VI-302",
      businessId: "samaru-provisions",
      buyerName: "Hauwa B.",
      body: "Can I get Golden Morn 900g if it is not on the catalog?",
      status: "Awaiting quote",
      createdAt: "2026-10-27T09:20:00.000Z",
    },
    {
      id: "VI-303",
      businessId: "samaru-provisions",
      buyerName: "Samuel K.",
      body: "What size is the powdered milk tin, and do you have another brand?",
      status: "Awaiting quote",
      createdAt: "2026-10-27T12:05:00.000Z",
      unread: true,
    },
    {
      id: "VI-304",
      businessId: "wellcare-pharmacy",
      buyerName: "Zainab M.",
      body: "Is the compact first aid kit currently available?",
      status: "Awaiting quote",
      createdAt: "2026-10-27T11:50:00.000Z",
    },
    {
      id: "VI-305",
      businessId: "safe-gas",
      buyerName: "Usman B.",
      body: "Can your approved provider collect a 12.5 kg cylinder from my hostel?",
      status: "Awaiting quote",
      createdAt: "2026-10-27T10:40:00.000Z",
    },
  ],
  settlements: [
    {
      id: "VS-1",
      businessId: "mamat",
      reference: "QE-23984",
      amountMinor: 365000,
      status: "Pending reconciliation",
      occurredAt: "2026-10-22T10:10:00.000Z",
    },
    {
      id: "VS-2",
      businessId: "mamat",
      reference: "QE-23921",
      amountMinor: 540000,
      status: "Settled",
      occurredAt: "2026-10-18T16:30:00.000Z",
    },
    {
      id: "VS-3",
      businessId: "samaru-provisions",
      reference: "QE-24012",
      amountMinor: 714000,
      status: "Pending reconciliation",
      occurredAt: "2026-10-26T13:30:00.000Z",
    },
    {
      id: "VS-4",
      businessId: "wellcare-pharmacy",
      reference: "QE-23996",
      amountMinor: 435000,
      status: "Settled",
      occurredAt: "2026-10-25T14:10:00.000Z",
    },
    {
      id: "VS-5",
      businessId: "safe-gas",
      reference: "QE-23988",
      amountMinor: 780000,
      status: "Pending reconciliation",
      occurredAt: "2026-10-24T17:20:00.000Z",
    },
  ],
  notifications: [
    {
      id: "VN-1",
      businessId: "mamat",
      category: "order",
      title: "New order awaiting review",
      body: "VO-24021 needs an availability decision.",
      createdAt: "2026-10-27T12:20:00.000Z",
      read: false,
      href: "/vendor/orders",
    },
    {
      id: "VN-2",
      businessId: "mamat",
      category: "payment",
      title: "Payment confirmed",
      body: "VO-24008 can move into preparation.",
      createdAt: "2026-10-27T11:40:00.000Z",
      read: false,
      href: "/vendor/orders",
    },
    {
      id: "VN-3",
      businessId: "samaru-provisions",
      category: "inquiry",
      title: "New product inquiry",
      body: "A buyer asked about a substitute milk brand.",
      createdAt: "2026-10-27T10:15:00.000Z",
      read: false,
      href: "/vendor/inquiries",
    },
    {
      id: "VN-4",
      businessId: "wellcare-pharmacy",
      category: "verification",
      title: "Restricted products remain blocked",
      body: "Permitted OTC and wellness sales are active; restricted medicine remains unavailable.",
      createdAt: "2026-10-26T09:00:00.000Z",
      read: false,
      href: "/vendor/settings",
    },
    {
      id: "VN-5",
      businessId: "samaru-provisions",
      category: "availability",
      title: "Milk stock is low",
      body: "Powdered milk is below its low-stock alert level.",
      createdAt: "2026-10-27T12:30:00.000Z",
      read: false,
      href: "/vendor/catalog",
    },
    {
      id: "VN-6",
      businessId: "wellcare-pharmacy",
      category: "order",
      title: "Permitted OTC order awaiting confirmation",
      body: "VO-24042 needs an availability decision.",
      createdAt: "2026-10-27T13:10:00.000Z",
      read: false,
      href: "/vendor/orders",
    },
    {
      id: "VN-7",
      businessId: "safe-gas",
      category: "order",
      title: "Cylinder refill request awaiting review",
      body: "VO-24056 needs final pricing and specialist fulfilment review.",
      createdAt: "2026-10-27T12:50:00.000Z",
      read: false,
      href: "/vendor/orders",
    },
  ],
};
let vendorSessionState = initialState;

export type VendorWorkspaceAction =
  | { type: "SELECT_BUSINESS"; id: string }
  | { type: "HYDRATE_OWNER_BUSINESSES"; businesses: VendorBusiness[] }
  | { type: "SET_ACTIVE_ROLE"; role: VendorRole }
  | { type: "MARK_NOTIFICATION_READ"; notificationId: string }
  | { type: "MARK_ALL_NOTIFICATIONS_READ"; businessId: string }
  | { type: "SAVE_PRODUCT"; businessId: string; product: VendorProduct }
  | {
      type: "SET_PRODUCT_STATUS";
      businessId: string;
      productId: string;
      status: VendorProductStatus;
    }
  | {
      type: "ARCHIVE_PRODUCT";
      businessId: string;
      productId: string;
      archive: boolean;
    }
  | { type: "SAVE_CATEGORY"; businessId: string; category: VendorCategory }
  | {
      type: "SET_CATEGORY_STATUS";
      businessId: string;
      categoryId: string;
      status: VendorCategory["status"];
    }
  | { type: "ORDER_TRANSITION"; orderId: string; status: VendorOrder["status"] }
  | { type: "SEND_QUOTE"; inquiryId: string; quote: VendorQuote }
  | { type: "SET_STORE_STATUS"; businessId: string; status: VendorStoreStatus }
  | { type: "SAVE_HOURS"; businessId: string; hours: VendorBusiness["hours"] }
  | {
      type: "UPDATE_SETTINGS";
      businessId: string;
      settings: Partial<VendorSettings>;
    }
  | { type: "SUBMIT_DOCUMENT"; businessId: string; document: VendorDocument }
  | { type: "INVITE_STAFF"; businessId: string; member: VendorStaffMember }
  | {
      type: "UPDATE_STAFF_ROLE";
      businessId: string;
      staffId: string;
      role: VendorStaffMember["role"];
    }
  | { type: "REVOKE_STAFF"; businessId: string; staffId: string }
  | { type: "HYDRATE_ORDERS"; businessId: string; orders: VendorOrder[] }
  | { type: "HYDRATE_CATALOG"; businessId: string; products: VendorProduct[] };

function updateBusiness(
  state: VendorWorkspaceState,
  id: string,
  update: (business: VendorBusiness) => VendorBusiness,
) {
  return {
    ...state,
    businesses: state.businesses.map((business) =>
      business.id === id ? update(business) : business,
    ),
  };
}

function isActiveBusiness(state: VendorWorkspaceState, businessId: string) {
  return state.selectedBusinessId === businessId;
}

function canTransitionOrder(
  order: VendorOrder,
  business: VendorBusiness,
  role: VendorRole,
  next: VendorOrder["status"],
) {
  if (order.businessId !== business.id || !permissionsFor(role).manageOrders)
    return false;
  if (
    business.capabilities.requiresComplianceReview &&
    business.settings.verification !== "verified"
  )
    return false;

  const paidAndFulfilmentReady =
    order.payment === "Payment confirmed" &&
    (order.fulfillment !== "QuickErrand delivery" ||
      order.fulfillmentReadiness === "ready") &&
    (order.fulfillment !== "Approved provider delivery" ||
      order.fulfillmentReadiness === "ready");

  const permitted: Partial<
    Record<VendorOrder["status"], VendorOrder["status"][]>
  > = {
    "Awaiting response": [
      "Awaiting buyer payment",
      "Price revision requested",
      "Rejected",
    ],
    "Awaiting buyer payment": paidAndFulfilmentReady
      ? [
          business.type === "grocery"
            ? "Packing"
            : business.type === "gas"
              ? "Refill in progress"
              : "Preparing",
        ]
      : [],
    "Price revision requested": ["Rejected"],
    Preparing: ["Ready for pickup"],
    Packing: ["Ready for pickup"],
    "Refill in progress": ["Ready for return"],
    // Vendor staff can confirm personal pickup only. Runner/provider delivery
    // completion is an authoritative fulfilment event, not a vendor action.
    "Ready for return": [],
    "Ready for pickup":
      order.fulfillment === "Pickup" ? ["Completed"] : ["In fulfilment"],
    "In fulfilment": [],
  };

  return permitted[order.status]?.includes(next) ?? false;
}

export function vendorWorkspaceReducer(
  state: VendorWorkspaceState,
  action: VendorWorkspaceAction,
): VendorWorkspaceState {
  switch (action.type) {
    case "HYDRATE_OWNER_BUSINESSES": {
      const businesses = action.businesses.length
        ? action.businesses
        : [noBusinessWorkspace(initialState.businesses)];
      const businessIds = new Set(businesses.map((business) => business.id));
      const selectedBusinessId = businessIds.has(state.selectedBusinessId)
        ? state.selectedBusinessId
        : businesses[0].id;
      return {
        ...state,
        selectedBusinessId,
        businesses,
        // Do not carry fixture data into an authenticated owner's workspace.
        orders: state.orders.filter((order) => businessIds.has(order.businessId)),
        inquiries: state.inquiries.filter((inquiry) => businessIds.has(inquiry.businessId)),
        settlements: state.settlements.filter((settlement) => businessIds.has(settlement.businessId)),
        notifications: state.notifications.filter((notification) => businessIds.has(notification.businessId)),
      };
    }
    case "SELECT_BUSINESS":
      return state.businesses.some((business) => business.id === action.id)
        ? { ...state, selectedBusinessId: action.id }
        : state;
    case "HYDRATE_ORDERS": {
      const remaining = state.orders.filter(
        (o) => o.businessId !== action.businessId,
      );
      return {
        ...state,
        orders: [...action.orders, ...remaining],
      };
    }
    case "HYDRATE_CATALOG": {
      return updateBusiness(state, action.businessId, (business) => {
        const liveIds = new Set(action.products.map((p) => p.id));
        const remainingMock = business.products.filter((p) => !liveIds.has(p.id));
        return {
          ...business,
          products: [...action.products, ...remainingMock],
        };
      });
    }
    case "SET_ACTIVE_ROLE":
      return { ...state, activeRole: action.role };
    case "MARK_NOTIFICATION_READ":
      return {
        ...state,
        notifications: state.notifications.map((notification) =>
          notification.id === action.notificationId
            ? { ...notification, read: true }
            : notification,
        ),
      };
    case "MARK_ALL_NOTIFICATIONS_READ":
      return {
        ...state,
        notifications: state.notifications.map((notification) =>
          notification.businessId === action.businessId
            ? { ...notification, read: true }
            : notification,
        ),
      };
    case "SAVE_PRODUCT":
      if (
        !isActiveBusiness(state, action.businessId) ||
        !permissionsFor(state.activeRole).manageCatalog
      )
        return state;
      return updateBusiness(state, action.businessId, (business) => {
        const exists = business.products.some(
          (item) => item.id === action.product.id,
        );
        return {
          ...business,
          products: exists
            ? business.products.map((item) =>
                item.id === action.product.id ? action.product : item,
              )
            : [...business.products, action.product],
        };
      });
    case "SET_PRODUCT_STATUS":
      if (
        !isActiveBusiness(state, action.businessId) ||
        !permissionsFor(state.activeRole).manageCatalog
      )
        return state;
      return updateBusiness(state, action.businessId, (business) => ({
        ...business,
        products: business.products.map((product) =>
          product.id === action.productId
            ? product.restricted && action.status === "Available"
              ? product
              : { ...product, status: action.status }
            : product,
        ),
      }));
    case "ARCHIVE_PRODUCT":
      if (
        !isActiveBusiness(state, action.businessId) ||
        !permissionsFor(state.activeRole).manageCatalog
      )
        return state;
      return updateBusiness(state, action.businessId, (business) => ({
        ...business,
        products: business.products.map((product) =>
          product.id === action.productId
            ? { ...product, status: action.archive ? "Archived" : "Hidden" }
            : product,
        ),
      }));
    case "SAVE_CATEGORY":
      if (
        !isActiveBusiness(state, action.businessId) ||
        !permissionsFor(state.activeRole).manageCatalog
      )
        return state;
      return updateBusiness(state, action.businessId, (business) => {
        const exists = business.categories.some(
          (item) => item.id === action.category.id,
        );
        return {
          ...business,
          categories: exists
            ? business.categories.map((item) =>
                item.id === action.category.id ? action.category : item,
              )
            : [...business.categories, action.category],
        };
      });
    case "SET_CATEGORY_STATUS":
      if (
        !isActiveBusiness(state, action.businessId) ||
        !permissionsFor(state.activeRole).manageCatalog
      )
        return state;
      return updateBusiness(state, action.businessId, (business) => ({
        ...business,
        categories: business.categories.map((category) =>
          category.id === action.categoryId
            ? { ...category, status: action.status }
            : category,
        ),
      }));
    case "ORDER_TRANSITION":
      return {
        ...state,
        orders: state.orders.map((order) => {
          if (order.id !== action.orderId) return order;
          const business = state.businesses.find(
            (item) => item.id === order.businessId,
          );
          if (
            !business ||
            !canTransitionOrder(
              order,
              business,
              state.activeRole,
              action.status,
            )
          )
            return order;
          return {
            ...order,
            status: action.status,
            activity: [
              ...(order.activity ?? []),
              {
                label: action.status,
                at: new Date().toISOString(),
                detail: "Updated by authorized vendor staff.",
              },
            ],
          };
        }),
      };
    case "SEND_QUOTE":
      if (!permissionsFor(state.activeRole).manageOrders) return state;
      if (
        !state.inquiries.some(
          (item) =>
            item.id === action.inquiryId &&
            item.businessId === state.selectedBusinessId,
        )
      )
        return state;
      return {
        ...state,
        inquiries: state.inquiries.map((inquiry) =>
          inquiry.id === action.inquiryId
            ? { ...inquiry, status: "Quoted", quote: action.quote }
            : inquiry,
        ),
      };
    case "SET_STORE_STATUS":
      if (!isActiveBusiness(state, action.businessId)) return state;
      return updateBusiness(state, action.businessId, (business) => {
        if (
          !permissionsFor(state.activeRole).manageSettings ||
          (action.status === "Open" &&
            business.capabilities.requiresComplianceReview &&
            business.settings.verification !== "verified")
        )
          return business;
        return { ...business, status: action.status };
      });
    case "SAVE_HOURS":
      if (!isActiveBusiness(state, action.businessId)) return state;
      return updateBusiness(state, action.businessId, (business) =>
        permissionsFor(state.activeRole).manageSettings
          ? { ...business, hours: action.hours }
          : business,
      );
    case "UPDATE_SETTINGS":
      if (
        !isActiveBusiness(state, action.businessId) ||
        !permissionsFor(state.activeRole).manageSettings
      )
        return state;
      return updateBusiness(state, action.businessId, (business) => ({
        ...business,
        settings: {
          ...business.settings,
          ...action.settings,
          profile: { ...business.settings.profile, ...action.settings.profile },
          settlement: {
            ...business.settings.settlement,
            ...action.settings.settlement,
          },
          notifications: {
            ...business.settings.notifications,
            ...action.settings.notifications,
          },
          service: { ...business.settings.service, ...action.settings.service },
          security: {
            ...business.settings.security,
            ...action.settings.security,
          },
        },
      }));
    case "SUBMIT_DOCUMENT":
      if (
        !isActiveBusiness(state, action.businessId) ||
        !permissionsFor(state.activeRole).manageSettings
      )
        return state;
      return updateBusiness(state, action.businessId, (business) => ({
        ...business,
        settings: {
          ...business.settings,
          // Submission creates evidence for operations; it does not alter approval.
          documents: [...business.settings.documents, action.document],
        },
      }));
    case "INVITE_STAFF":
      if (
        !isActiveBusiness(state, action.businessId) ||
        !permissionsFor(state.activeRole).manageStaff
      )
        return state;
      return updateBusiness(state, action.businessId, (business) => ({
        ...business,
        settings: {
          ...business.settings,
          staff: [...business.settings.staff, action.member],
        },
      }));
    case "UPDATE_STAFF_ROLE":
      if (
        !isActiveBusiness(state, action.businessId) ||
        !permissionsFor(state.activeRole).manageStaff
      )
        return state;
      return updateBusiness(state, action.businessId, (business) => ({
        ...business,
        settings: {
          ...business.settings,
          staff: business.settings.staff.map((member) =>
            member.id === action.staffId
              ? { ...member, role: action.role }
              : member,
          ),
        },
      }));
    case "REVOKE_STAFF":
      if (
        !isActiveBusiness(state, action.businessId) ||
        !permissionsFor(state.activeRole).manageStaff
      )
        return state;
      return updateBusiness(state, action.businessId, (business) => ({
        ...business,
        settings: {
          ...business.settings,
          staff: business.settings.staff.filter(
            (member) => member.id !== action.staffId,
          ),
        },
      }));
    default:
      return state;
  }
}

interface VendorWorkspaceContextValue {
  state: VendorWorkspaceState;
  business: VendorBusiness;
  activeRole: VendorRole;
  permissions: ReturnType<typeof permissionsFor>;
  orders: VendorOrder[];
  inquiries: VendorInquiry[];
  settlements: VendorWorkspaceState["settlements"];
  notifications: VendorNotification[];
  selectBusiness: (id: string) => void;
  setActiveRole: (role: VendorRole) => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  saveProduct: (product: VendorProduct) => void;
  setProductStatus: (productId: string, status: VendorProductStatus) => void;
  archiveProduct: (productId: string, archive: boolean) => void;
  saveCategory: (category: VendorCategory) => void;
  setCategoryStatus: (
    categoryId: string,
    status: VendorCategory["status"],
  ) => void;
  transitionOrder: (
    orderId: string,
    status: VendorOrder["status"],
  ) => Promise<void> | void;
  requestPriceRevision: (
    orderId: string,
    revisedTotalMinor: number,
    reason: string,
  ) => Promise<void> | void;
  sendQuote: (inquiryId: string, quote: VendorQuote) => void;
  setStoreStatus: (status: VendorStoreStatus) => void;
  saveHours: (hours: VendorBusiness["hours"]) => void;
  updateSettings: (settings: Partial<VendorSettings>) => void;
  submitDocument: (document: VendorDocument) => void;
  inviteStaff: (member: VendorStaffMember) => void;
  updateStaffRole: (staffId: string, role: VendorStaffMember["role"]) => void;
  revokeStaff: (staffId: string) => void;
}

const VendorWorkspaceContext =
  createContext<VendorWorkspaceContextValue | null>(null);

function sessionReducer(
  state: VendorWorkspaceState,
  action: VendorWorkspaceAction,
) {
  const next = vendorWorkspaceReducer(state, action);
  vendorSessionState = next;
  return next;
}

function getEffectiveVendorId(businessId: string): string | null {
  if (businessId === "mamat" || businessId === "mama-iya-delicacies") {
    return "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b01";
  }
  if (businessId === "samaru-provisions" || businessId === "samaru-fresh-mart") {
    return "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b02";
  }
  if (
    businessId === "wellcare-pharmacy" ||
    businessId === "wellcare" ||
    businessId === "wellcare-campus-pharmacy"
  ) {
    return "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03";
  }
  if (businessId === "green-cross" || businessId === "green-cross-health") {
    return "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b04";
  }
  if (businessId === "unity" || businessId === "unity-care-pharmacy") {
    return "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b05";
  }
  if (
    businessId === "samaru-gas" ||
    businessId === "abu-gas-depot-samaru" ||
    businessId === "safe-gas" ||
    businessId === "VD-404"
  ) {
    return "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b06";
  }
  if (businessId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(businessId)) {
    return businessId;
  }
  return null;
}

export function VendorWorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(sessionReducer, vendorSessionState);

  useEffect(() => {
    let cancelled = false;
    vendorApi
      .listMyVendors()
      .then((vendors) => {
        if (!cancelled) {
          dispatch({
            type: "HYDRATE_OWNER_BUSINESSES",
            businesses: vendors.map(mapOwnedVendor),
          });
        }
      })
      .catch(() => {
        // The approved workspace remains usable against mock data until the API is available.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function hydrateLiveVendor() {
      const vendorId = getEffectiveVendorId(state.selectedBusinessId);
      if (!vendorId) {
        return;
      }
      try {
        const [backendOrders, backendCatalog] = await Promise.all([
          vendorApi.listVendorOrders(vendorId).catch(() => null),
          vendorApi.getVendorCatalog(vendorId).catch(() => null),
        ]);

        if (!cancelled) {
          if (Array.isArray(backendOrders)) {
            const mappedOrders = backendOrders.map((o) =>
              mapBackendOrderToVendorOrder(o, state.selectedBusinessId),
            );
            dispatch({
              type: "HYDRATE_ORDERS",
              businessId: state.selectedBusinessId,
              orders: mappedOrders,
            });
          }

          if (backendCatalog && backendCatalog.length > 0) {
            const mappedProducts = backendCatalog.map((i) =>
              mapBackendCatalogItemToVendorProduct(i),
            );
            dispatch({
              type: "HYDRATE_CATALOG",
              businessId: state.selectedBusinessId,
              products: mappedProducts,
            });
          }
        }
      } catch (err) {
        console.warn("Live vendor hydration error:", err);
      }
    }

    hydrateLiveVendor();
    const interval = setInterval(() => {
      hydrateLiveVendor();
    }, 3500);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [state.selectedBusinessId]);

  const value = useMemo<VendorWorkspaceContextValue>(() => {
    const business =
      state.businesses.find((item) => item.id === state.selectedBusinessId) ??
      state.businesses[0];
    const forBusiness = <T extends { businessId: string }>(items: T[]) =>
      items.filter((item) => item.businessId === business.id);
    return {
      state,
      business,
      activeRole: state.activeRole,
      permissions: permissionsFor(state.activeRole),
      orders: forBusiness(state.orders),
      inquiries: forBusiness(state.inquiries),
      settlements: forBusiness(state.settlements),
      notifications: forBusiness(state.notifications),
      selectBusiness: (id) => dispatch({ type: "SELECT_BUSINESS", id }),
      setActiveRole: (role) => dispatch({ type: "SET_ACTIVE_ROLE", role }),
      markNotificationRead: (notificationId) =>
        dispatch({ type: "MARK_NOTIFICATION_READ", notificationId }),
      markAllNotificationsRead: () =>
        dispatch({
          type: "MARK_ALL_NOTIFICATIONS_READ",
          businessId: business.id,
        }),
      saveProduct: (product) => {
        dispatch({ type: "SAVE_PRODUCT", businessId: business.id, product });
        const vendorId = getEffectiveVendorId(business.id);
        if (!vendorId) return;
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(product.id);
        if (isUuid) {
          vendorApi
            .updateCatalogItem(vendorId, product.id, {
              name: product.name,
              description: product.description,
              priceKobo: product.priceMinor,
              imageUrl: product.image,
              isAvailable: product.status === "Available",
            })
            .catch((err) => console.warn("Live product update warning:", err));
        } else {
          vendorApi
            .addCatalogItem(vendorId, {
              name: product.name,
              description: product.description,
              priceKobo: product.priceMinor,
              imageUrl: product.image,
              isAvailable: product.status === "Available",
            })
            .then((saved) => {
              if (saved?.id) {
                dispatch({
                  type: "SAVE_PRODUCT",
                  businessId: business.id,
                  product: { ...product, id: saved.id },
                });
              }
            })
            .catch((err) => console.warn("Live product creation warning:", err));
        }
      },
      setProductStatus: (productId, status) => {
        dispatch({
          type: "SET_PRODUCT_STATUS",
          businessId: business.id,
          productId,
          status,
        });
        const vendorId = getEffectiveVendorId(business.id);
        if (!vendorId) return;
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId);
        if (isUuid) {
          vendorApi
            .updateCatalogItem(vendorId, productId, {
              isAvailable: status === "Available",
            })
            .catch((err) => console.warn("Live product status warning:", err));
        }
      },
      archiveProduct: (productId, archive) => {
        dispatch({
          type: "ARCHIVE_PRODUCT",
          businessId: business.id,
          productId,
          archive,
        });
        const vendorId = getEffectiveVendorId(business.id);
        if (!vendorId) return;
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId);
        if (isUuid) {
          vendorApi
            .updateCatalogItem(vendorId, productId, {
              isAvailable: !archive,
            })
            .catch((err) => console.warn("Live product archive warning:", err));
        }
      },
      saveCategory: (category) =>
        dispatch({ type: "SAVE_CATEGORY", businessId: business.id, category }),
      setCategoryStatus: (categoryId, status) =>
        dispatch({
          type: "SET_CATEGORY_STATUS",
          businessId: business.id,
          categoryId,
          status,
        }),
      transitionOrder: async (orderId, status) => {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId);
        if (isUuid) {
          const vendorId = getEffectiveVendorId(business.id);
          if (!vendorId) return;
          let backendStatus = "PREPARING";
          if (status === "Preparing") backendStatus = "PREPARING";
          else if (status === "Packing") backendStatus = "PACKING";
          else if (status === "Ready for pickup") backendStatus = "READY_FOR_PICKUP";
          else if (status === "Rejected") backendStatus = "REJECTED";
          else if (status === "Cancelled") backendStatus = "CANCELLED";
          else if (status === "Completed") backendStatus = "DELIVERED";
          else if (status === "Awaiting buyer payment") backendStatus = "PAYMENT_REQUIRED";
          else if (status === "Price revision requested") {
            throw new Error("Use requestPriceRevision for live orders.");
          }

          await vendorApi.updateOrderStatus(vendorId, orderId, backendStatus);
          dispatch({ type: "ORDER_TRANSITION", orderId, status });
          return;
        }
        dispatch({ type: "ORDER_TRANSITION", orderId, status });
      },
      requestPriceRevision: async (orderId, revisedTotalMinor, reason) => {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId);
        if (!isUuid) {
          dispatch({
            type: "ORDER_TRANSITION",
            orderId,
            status: "Price revision requested",
          });
          return;
        }
        const vendorId = getEffectiveVendorId(business.id);
        if (!vendorId) throw new Error("This business is not available for live order updates.");
        await vendorApi.reviseOrderPrice(vendorId, orderId, {
          revisedTotalKobo: revisedTotalMinor,
          reason,
        });
        dispatch({
          type: "ORDER_TRANSITION",
          orderId,
          status: "Price revision requested",
        });
      },
      sendQuote: (inquiryId, quote) =>
        dispatch({ type: "SEND_QUOTE", inquiryId, quote }),
      setStoreStatus: (status) =>
        dispatch({ type: "SET_STORE_STATUS", businessId: business.id, status }),
      saveHours: (hours) =>
        dispatch({ type: "SAVE_HOURS", businessId: business.id, hours }),
      updateSettings: (settings) =>
        dispatch({
          type: "UPDATE_SETTINGS",
          businessId: business.id,
          settings,
        }),
      submitDocument: (document) =>
        dispatch({
          type: "SUBMIT_DOCUMENT",
          businessId: business.id,
          document,
        }),
      inviteStaff: (member) =>
        dispatch({ type: "INVITE_STAFF", businessId: business.id, member }),
      updateStaffRole: (staffId, role) =>
        dispatch({
          type: "UPDATE_STAFF_ROLE",
          businessId: business.id,
          staffId,
          role,
        }),
      revokeStaff: (staffId) =>
        dispatch({ type: "REVOKE_STAFF", businessId: business.id, staffId }),
    };
  }, [state]);
  return createElement(VendorWorkspaceContext.Provider, { value }, children);
}

export function useVendorWorkspace() {
  const value = useContext(VendorWorkspaceContext);
  if (!value) {
    throw new Error(
      "useVendorWorkspace must be used within VendorWorkspaceProvider",
    );
  }
  return value;
}

export const vendorWorkspaceSeed = initialState;
