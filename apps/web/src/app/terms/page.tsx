import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";
import { TERMS_VERSION } from "@/lib/api/auth.api";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Terms of Service (draft)" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated={TERMS_VERSION}>
      <section>
        <h2>1. Who we are and what we do</h2>
        <p>
          QuickErrand is a campus marketplace. We connect you with independent vendors and independent runners who buy,
          collect and deliver items for you. You must be 18 or older to create an account.
        </p>
      </section>
      <section>
        <h2>2. Prices and fees</h2>
        <ul>
          <li>Before you pay, we show the full breakdown: item subtotal, delivery fee, service fee, any urgency fee, VAT and any tip you chose.</li>
          <li>The total you approve is the most you will be charged for that order. If a vendor or runner finds the price has changed, we ask you to approve the new total before anything more is charged.</li>
          <li>Custom errand and package estimates you enter are estimates only; the runner will confirm the actual cost before purchase.</li>
        </ul>
      </section>
      <section>
        <h2>3. Payment</h2>
        <p>Payments are processed by our payment provider (Paystack). We never see or store your full card details.</p>
      </section>
      <section>
        <h2>4. Cancellations and refunds</h2>
        <ul>
          <li>You can cancel free of charge until a vendor starts preparing your order or a runner has bought items for you.</li>
          <li>After that, we may deduct costs already incurred and tell you the amount before you confirm.</li>
          <li>Refunds go back to the original payment method. They are not converted into QuickErrand credit.</li>
          <li>If an order is late, wrong or missing items, report it from the order page within 24 hours.</li>
        </ul>
      </section>
      <section>
        <h2>5. Prohibited items</h2>
        <p>You may not use QuickErrand to request or send:</p>
        <ul>
          <li>Weapons, drugs, prescription medicines, alcohol or tobacco for anyone under 18, or anything illegal.</li>
          <li>Cash, cards, ID documents, exam papers or other people’s property without their consent.</li>
          <li>Hazardous items, including gas cylinders, unless the service is enabled and the runner is specially approved for it.</li>
          <li>Live animals, perishables that cannot be safely carried, or items larger than a runner can carry.</li>
        </ul>
      </section>
      <section>
        <h2>6. Packages</h2>
        <p>
          The declared value of a package must not exceed <strong>₦[PACKAGE VALUE CAP – TO BE CONFIRMED]</strong>. Do not
          send items worth more than this. Our liability for a lost or damaged package is limited to the declared value
          up to that cap.
        </p>
      </section>
      <section>
        <h2>7. Runners</h2>
        <p>
          Runners are independent contractors, not QuickErrand employees. They choose when to work and which jobs to
          accept. Runners must be verified before they receive jobs; gas deliveries need a separate approval.
        </p>
      </section>
      <section>
        <h2>8. Vendors</h2>
        <p>
          Vendors are independent businesses responsible for the food and goods they sell, including food safety,
          hygiene, accurate descriptions, allergen information and any licences they need.
        </p>
      </section>
      <section>
        <h2>9. Your account</h2>
        <ul>
          <li>Keep your password private. Tell us immediately if you think someone else has used your account.</li>
          <li>Be respectful to runners, vendors and support staff. We may suspend accounts that abuse others or the service.</li>
          <li>You can delete your account at any time from your profile. We keep some payment records where the law requires.</li>
        </ul>
      </section>
      <section>
        <h2>10. Contact and complaints</h2>
        <p>
          Contact support from the app or at [SUPPORT EMAIL – TO BE CONFIRMED]. Our{" "}
          <Link className="text-action underline" href={routes.privacy}>Privacy Notice</Link> explains how we use your data.
        </p>
      </section>
    </LegalPage>
  );
}
