import { DispatchModule } from "@/features/admin/modules/dispatch-module";

/** Overview links here with ?stuck=1 or ?status=SEARCHING_RUNNER. */
export default async function AdminDispatchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <DispatchModule initialFilter={params.stuck ? "stuck" : params.status === "SEARCHING_RUNNER" ? "searching" : "all"} />;
}
