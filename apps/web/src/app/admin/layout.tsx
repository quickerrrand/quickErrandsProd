import { AdminShell } from "@/features/admin/admin-workspace";

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
