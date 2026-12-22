"use client";

import { BuyerPage } from "@/components/layout/buyer-page";
import { ErrorState } from "@/components/ui/async-states";

export default function StoreError({ reset }: { reset: () => void }) {
  return (
    <BuyerPage title="Store unavailable">
      <ErrorState title="We couldn’t load this store" retry={reset} />
    </BuyerPage>
  );
}
