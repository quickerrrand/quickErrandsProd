import type { ProductOptionGroup } from "./option-groups";

export type VendorKind = "food" | "grocery";

export interface ProductOption {
  /** Catalog option id; required to quote/order live items. */
  id?: string;
  name: string;
  priceMinor: number;
}

export interface ProductVariant extends ProductOption {
  required?: boolean;
}

export interface FoodCategory {
  id: string;
  label: string;
  localRecommendation?: boolean;
}

export const foodCategories: FoodCategory[] = [
  { id: "meals", label: "Meals" },
  { id: "quick-bites", label: "Quick Bites", localRecommendation: true },
  { id: "bakery", label: "Bakery" },
  { id: "drinks", label: "Drinks" },
];

const foodCategoryGroups: Record<string, readonly string[]> = {
  meals: ["meals"],
  "quick-bites": ["quick-bites", "shawarma-wraps", "snacks-pastries"],
  bakery: ["bakery", "bread-bakery", "ice-cream-desserts"],
  drinks: ["drinks"],
};

function productMatchesFoodCategory(product: Product, categoryId: string) {
  return (foodCategoryGroups[categoryId] ?? [categoryId]).includes(
    product.categoryId ?? "",
  );
}

export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  categoryId?: string;
  image: string;
  priceMinor: number;
  options?: ProductOption[];
  variants?: ProductVariant[];
  addOns?: ProductOption[];
  /** Server option groups with their selection rules; takes precedence over variants/addOns. */
  optionGroups?: ProductOptionGroup[];
  aliases?: string[];
  available?: boolean;
}

export interface Vendor {
  id: string;
  slug: string;
  kind: VendorKind;
  name: string;
  category: string;
  image: string;
  /** Omitted when the server has no real figure; never invent one. */
  rating?: number;
  status: "Open" | "Busy" | "Closed";
  eta?: string;
  deliveryMinor?: number;
  description: string;
  products: Product[];
  autoAcceptOrders?: boolean;
  serviceType?: string;
  /** Human-readable opening hours for today, from vendor data. */
  hoursToday?: string;
}

export function productSearchText(product: Product) {
  return [product.name, product.category, ...(product.aliases ?? [])]
    .join(" ")
    .toLowerCase();
}

export function vendorMatchesFoodCategory(vendor: Vendor, categoryId: string) {
  return vendor.products.some(
    (product) =>
      product.available !== false && productMatchesFoodCategory(product, categoryId),
  );
}

export function availableMenuPreview(vendor: Vendor, categoryId = "all") {
  return vendor.products.filter(
    (product) =>
      product.available !== false &&
      (categoryId === "all" || productMatchesFoodCategory(product, categoryId)),
  );
}

/** Demo fixtures — shown only when NEXT_PUBLIC_DEMO_MODE=true. */
export const vendors: Vendor[] = [
  {
    id: "mamat",
    slug: "mamat-kitchen",
    kind: "food",
    name: "MamaT Kitchen",
    category: "Nigerian meals",
    image: "/images/jollof-chicken.webp",
    rating: 4.7,
    status: "Open",
    eta: "15–25 mins",
    deliveryMinor: 50000,
    autoAcceptOrders: true,
    description: "Fresh campus favourites, cooked daily and packed with care.",
    products: [
      {
        id: "jollof",
        name: "Smoky jollof rice",
        description: "Party-style rice with vegetables.",
        category: "Rice",
        categoryId: "meals",
        image: "/images/catalog/mamat-jollof.webp",
        priceMinor: 260000,
        options: [
          { name: "Grilled chicken", priceMinor: 140000 },
          { name: "Fried plantain", priceMinor: 60000 },
        ],
      },
      {
        id: "fried-rice",
        name: "Fried rice",
        description: "Seasoned rice with crisp vegetables.",
        category: "Rice",
        categoryId: "meals",
        image: "/images/catalog/mamat-fried-rice-plain.webp",
        priceMinor: 280000,
      },
      {
        id: "pounded-yam",
        name: "Pounded yam & egusi",
        description: "Smooth swallow with rich egusi soup.",
        category: "Swallow",
        categoryId: "meals",
        image: "/images/catalog/mamat-pounded-yam.webp",
        priceMinor: 320000,
        options: [
          { name: "Beef", priceMinor: 90000 },
          { name: "Goat meat", priceMinor: 130000 },
        ],
      },
      {
        id: "chicken",
        name: "Grilled chicken",
        description: "Spiced, flame-grilled quarter chicken.",
        category: "Proteins",
        categoryId: "meals",
        image: "/images/catalog/mamat-grilled-chicken.webp",
        priceMinor: 180000,
      },
      {
        id: "zobo",
        name: "Chilled zobo",
        description: "Hibiscus drink, lightly sweetened.",
        category: "Drinks",
        categoryId: "drinks",
        image: "/images/catalog/mamat-zobo.webp",
        priceMinor: 70000,
      },
    ],
  },
  {
    id: "shawarma",
    slug: "campus-shawarma",
    kind: "food",
    name: "Campus Shawarma",
    category: "Shawarma & snacks",
    image: "/images/chicken-shawarma.webp",
    rating: 4.6,
    status: "Busy",
    eta: "25–35 mins",
    deliveryMinor: 80000,
    description: "Hot wraps and quick bites near main campus.",
    products: [
      {
        id: "mackd",
        name: "MackD loaded bread",
        description:
          "ABU favourite: fresh bread, vegetables, sauce and your filling.",
        category: "Quick Bites",
        categoryId: "quick-bites",
        image: "/images/chicken-shawarma.webp",
        priceMinor: 80000,
        aliases: ["MackD", "loaded bread", "suya bread"],
        variants: [
          { name: "Small", priceMinor: 0, required: true },
          { name: "Medium", priceMinor: 40000, required: true },
          { name: "Large", priceMinor: 90000, required: true },
        ],
        addOns: [
          { name: "Suya filling", priceMinor: 50000 },
          { name: "Extra vegetables", priceMinor: 15000 },
          { name: "Extra sauce", priceMinor: 10000 },
        ],
      },
      {
        id: "shawarma",
        name: "Chicken shawarma",
        description: "Toasted wrap with chicken, vegetables and house sauce.",
        category: "Shawarma & Wraps",
        categoryId: "shawarma-wraps",
        image: "/images/chicken-shawarma.webp",
        priceMinor: 150000,
        variants: [
          { name: "Regular", priceMinor: 0, required: true },
          { name: "Large", priceMinor: 50000, required: true },
        ],
        addOns: [{ name: "Extra chicken", priceMinor: 60000 }],
      },
      {
        id: "cold-drink",
        name: "Chilled soft drink",
        description: "Cold drink to pair with a quick bite.",
        category: "Drinks",
        categoryId: "drinks",
        image: "/images/chicken-shawarma.webp",
        priceMinor: 40000,
      },
    ],
  },
  {
    id: "frost",
    slug: "frost-and-crumb",
    kind: "food",
    name: "Frost & Crumb",
    category: "Ice cream & treats",
    image: "/images/catalog/frost-ice-cream.png",
    rating: 4.5,
    status: "Closed",
    eta: "Opens tomorrow",
    deliveryMinor: 60000,
    description: "Cold treats and baked favourites.",
    products: [
      {
        id: "vanilla-cup",
        name: "Vanilla ice cream cup",
        description: "Cold vanilla ice cream with an optional topping.",
        category: "Ice Cream & Desserts",
        categoryId: "ice-cream-desserts",
        image: "/images/catalog/frost-ice-cream.png",
        priceMinor: 90000,
        addOns: [{ name: "Chocolate topping", priceMinor: 20000 }],
      },
      {
        id: "meat-pie",
        name: "Fresh meat pie",
        description: "Warm pastry from today’s bake.",
        category: "Snacks & Pastries",
        categoryId: "snacks-pastries",
        image: "/images/catalog/frost-ice-cream.png",
        priceMinor: 60000,
      },
      {
        id: "bread-roll",
        name: "Fresh bread roll",
        description: "Soft bakery roll, baked today.",
        category: "Bread & Bakery",
        categoryId: "bread-bakery",
        image: "/images/catalog/catalog-bread.webp",
        priceMinor: 35000,
      },
    ],
  },
  {
    id: "samaru",
    slug: "samaru-provisions",
    kind: "grocery",
    name: "Samaru Provisions",
    category: "Groceries & essentials",
    image: "/images/campus-grocery.webp",
    rating: 4.5,
    status: "Open",
    eta: "10–20 mins",
    deliveryMinor: 70000,
    description: "Everyday groceries and hostel essentials.",
    products: [
      {
        id: "milk",
        name: "Peak milk",
        description: "Full cream milk, 400 g tin.",
        category: "Breakfast",
        image: "/images/catalog/catalog-milk.webp",
        priceMinor: 230000,
      },
      {
        id: "bread",
        name: "Fresh sliced bread",
        description: "Soft family loaf, baked today.",
        category: "Bakery",
        image: "/images/catalog/catalog-bread.webp",
        priceMinor: 120000,
      },
      {
        id: "eggs",
        name: "Fresh eggs",
        description: "One crate, 30 medium eggs.",
        category: "Fresh food",
        image: "/images/catalog/catalog-eggs.webp",
        priceMinor: 550000,
      },
      {
        id: "noodles",
        name: "Instant noodles pack",
        description: "Chicken flavour, pack of ten.",
        category: "Pantry",
        image: "/images/catalog/catalog-noodles.webp",
        priceMinor: 320000,
      },
    ],
  },
  {
    id: "corner",
    slug: "campus-corner",
    kind: "grocery",
    name: "Campus Corner",
    category: "Snacks & essentials",
    image: "/images/catalog/campus-corner.png",
    rating: 4.4,
    status: "Open",
    eta: "15–25 mins",
    deliveryMinor: 65000,
    description: "Quick essentials from the hostel gate.",
    products: [],
  },
];

/** Demo-mode fixture lookup only (NEXT_PUBLIC_DEMO_MODE=true). Production reads vendors from the API. */
export const findVendor = (slug: string): Vendor | undefined =>
  vendors.find((vendor) => vendor.slug === slug || vendor.id === slug);
