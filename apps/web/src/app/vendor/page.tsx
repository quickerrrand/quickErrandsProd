import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

export default function VendorRootPage() {
  redirect(routes.vendor.overview);
}
