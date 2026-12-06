import type { HomeRepository } from "../home-repository";
import type { HomeData } from "@/lib/types/home";
const homeFixture: HomeData = {
  user: {
    firstName: "Amina",
    campus: "ABU Samaru, Zaria",
    avatar: "/images/runner-portrait.webp",
    greeting: "Good morning",
  },
  services: [
    {
      id: "food",
      name: "Food & Drinks",
      description: "Meals, snacks and drinks",
      tone: "orange",
      availability: "available",
    },
    {
      id: "grocery",
      name: "Groceries & Shops",
      description: "Essentials and everyday items",
      tone: "green",
      availability: "available",
    },
    {
      id: "pharmacy",
      name: "Pharmacy & Wellness",
      description: "OTC care, first aid and wellness",
      tone: "green",
      availability: "available",
    },
    {
      id: "package",
      name: "Send Package",
      description: "Documents, gifts and items",
      tone: "blue",
      availability: "available",
    },
    {
      id: "errand",
      name: "Custom Errand",
      description: "Safe tasks, clearly priced",
      tone: "purple",
      availability: "available",
    },
    {
      id: "gas",
      name: "Gas Refill",
      description: "Qualified partners only",
      tone: "red",
      availability: "compliance-gated",
    },
    {
      id: "laundry",
      name: "Laundry & Dry Cleaning",
      description: "Planned for a later release",
      tone: "slate",
      availability: "later",
    },
  ],
  vendors: [
    {
      id: "mamat",
      name: "MamaT Kitchen",
      category: "Food & Drinks",
      image: "/images/jollof-chicken.webp",
      rating: 4.7,
      status: "Open",
      eta: "15–25 mins",
      deliveryFromMinor: 50000,
    },
    {
      id: "samaru",
      name: "Samaru Provisions",
      category: "Groceries & Shops",
      image: "/images/campus-grocery.webp",
      rating: 4.5,
      status: "Open",
      eta: "10–20 mins",
      deliveryFromMinor: 100000,
    },
    {
      id: "shawarma",
      name: "Campus Shawarma",
      category: "Food & Drinks",
      image: "/images/chicken-shawarma.webp",
      rating: 4.6,
      status: "Open",
      eta: "15–25 mins",
      deliveryFromMinor: 80000,
    },
  ],
  runners: [
    {
      id: "sulaiman",
      name: "Sulaiman A.",
      area: "Samaru",
      distance: "0.8 km",
      rating: 4.8,
      image: "/images/runner-portrait.webp",
      transport: "Bike",
      verificationLabel: "Demo verified profile",
    },
    {
      id: "habib",
      name: "Habib K.",
      area: "Main Campus",
      distance: "1.2 km",
      rating: 4.7,
      image: "/images/runner-portrait.webp",
      transport: "Bicycle",
      verificationLabel: "Demo verified profile",
    },
    {
      id: "daniel",
      name: "Daniel O.",
      area: "ABU Gate",
      distance: "1.5 km",
      rating: 4.6,
      image: "/images/runner-portrait.webp",
      transport: "Bike",
      verificationLabel: "Demo verified profile",
    },
  ],
  activities: [
    {
      id: "a1",
      title: "Jollof Rice + Chicken",
      provider: "MamaT Kitchen",
      status: "Delivered",
      time: "Today, 10:24 AM",
      image: "/images/jollof-chicken.webp",
    },
    {
      id: "a2",
      title: "Assorted Groceries",
      provider: "Samaru Provisions",
      status: "On the way",
      time: "Today, 9:15 AM",
      image: "/images/campus-grocery.webp",
    },
    {
      id: "a3",
      title: "Chicken Shawarma",
      provider: "Campus Shawarma",
      status: "Preparing",
      time: "Today, 8:40 AM",
      image: "/images/chicken-shawarma.webp",
    },
  ],
  activeRequest: {
    title: "Your request is moving",
    detail: "Send study notes · On the way · ETA 12–15 mins",
  },
};
export class MockHomeRepository implements HomeRepository {
  constructor(private readonly now: () => Date = () => new Date()) {}

  async getHome() {
    const data = structuredClone(homeFixture);
    const hour = Number(
      new Intl.DateTimeFormat("en-NG", {
        hour: "numeric",
        hour12: false,
        timeZone: "Africa/Lagos",
      }).format(this.now()),
    );
    data.user.greeting =
      hour < 12
        ? "Good morning"
        : hour < 17
          ? "Good afternoon"
          : "Good evening";

    try {
      const res = await fetch(
        (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:4000/api/v1") +
          "/campuses/018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01/vendors",
        { cache: "no-store" },
      );
      if (res.ok) {
        const liveVendors = await res.json();
        if (Array.isArray(liveVendors) && liveVendors.length > 0) {
          data.vendors = liveVendors.slice(0, 6).map((v: any) => ({
            id: v.slug || v.id,
            name: v.name,
            category:
              v.category === "FOOD_AND_DRINKS"
                ? "Food & Drinks"
                : "Groceries & Shops",
            image:
              v.logoUrl ||
              v.bannerUrl ||
              (v.category === "FOOD_AND_DRINKS"
                ? "/images/jollof-chicken.webp"
                : "/images/campus-grocery.webp"),
            rating: 4.8,
            status: v.isOpen ? "Open" : "Closed",
            eta: "15–25 mins",
            deliveryFromMinor: 50000,
          }));
        }
      }
    } catch {
      // Gracefully fall back to fixture vendors
    }

    return data;
  }
}
export const homeRepository: HomeRepository = new MockHomeRepository();
