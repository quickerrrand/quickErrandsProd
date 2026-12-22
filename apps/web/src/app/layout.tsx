import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist } from "next/font/google";
import { BuyerDemoProvider } from "@/features/buyer-state/buyer-demo-provider";
import { SessionGate } from "@/components/auth/session-gate";
import { SessionProvider } from "@/features/session/session-provider";
import { isDemoMode } from "@/lib/demo-mode";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
export const metadata: Metadata = {
  title: { default: "QuickErrand", template: "%s | QuickErrand" },
  description:
    "Campus stores, deliveries and safe errands in one calm experience.",
  icons: { icon: "/brand/quickerrand-icon.png" },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={geist.variable}
      data-scroll-behavior="smooth"
    >
      <body className="min-h-dvh bg-canvas text-text antialiased">
        {isDemoMode && (
          <p role="note" className="bg-warning-soft px-4 py-2 text-center text-xs font-medium text-warning">
            Demo mode — sample data only. No real orders, payments or deliveries.
          </p>
        )}
        <SessionProvider>
          <BuyerDemoProvider>
            <SessionGate>
              <Suspense>{children}</Suspense>
            </SessionGate>
          </BuyerDemoProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
