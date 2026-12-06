import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

export default function RunnerRootPage() {
  redirect(routes.runner.dashboard);
}
