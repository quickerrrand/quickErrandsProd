import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { BuyerDemoProvider } from "@/features/buyer-state/buyer-demo-provider";
import { SessionGate } from "@/components/auth/session-gate";
import { SessionProvider } from "@/features/session/session-provider";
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
      suppressHydrationWarning
    >
      <body
        className="min-h-dvh bg-canvas text-text antialiased"
        suppressHydrationWarning
      >
        <SessionProvider>
          <BuyerDemoProvider>
            <SessionGate>{children}</SessionGate>
          </BuyerDemoProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
