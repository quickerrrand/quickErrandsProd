import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { TERMS_VERSION } from "@/lib/api/auth.api";

export const metadata: Metadata = { title: "Privacy Notice (draft)" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Notice" updated={TERMS_VERSION}>
      <p>
        This notice explains how QuickErrand (“we”) collects and uses your personal data under the Nigeria Data
        Protection Act 2023 (NDPA). We are the data controller for the data described here.
      </p>
      <section>
        <h2>What we collect</h2>
        <ul>
          <li>Account: name, email, phone number, date of birth, password (stored only as a secure hash).</li>
          <li>Orders: items, delivery landmarks and saved places, messages with vendors and runners, ratings and reports.</li>
          <li>Payments: payment reference and status from Paystack. We do not receive full card numbers.</li>
          <li>Location: your device location only when you choose to use it to set a delivery point, and a runner’s location only while they are on an active job.</li>
          <li>Runners and vendors: identity and business documents needed for verification, and payout account details.</li>
          <li>Technical: device and log data needed to keep the service secure.</li>
        </ul>
      </section>
      <section>
        <h2>Why we use it and our lawful basis</h2>
        <ul>
          <li>To create your account and deliver orders — performance of our contract with you.</li>
          <li>To verify runners and vendors, prevent fraud and keep records required by law — legal obligation and legitimate interests.</li>
          <li>To send order and account notifications — performance of contract.</li>
          <li>To send marketing — only with your consent, which you can withdraw at any time.</li>
        </ul>
      </section>
      <section>
        <h2>Who we share it with</h2>
        <ul>
          <li>The vendor and runner handling your order receive only what they need (for example, your first name, delivery landmark and, for packages, a contact number for that delivery only).</li>
          <li>Service providers: Paystack (payments), our SMS provider (verification codes and alerts), cloud hosting and file storage providers. They act on our instructions.</li>
          <li>Authorities, where the law requires it.</li>
        </ul>
        <p>We do not sell your personal data.</p>
      </section>
      <section>
        <h2>International transfers</h2>
        <p>
          Some providers store data outside Nigeria. Where they do, we rely on safeguards permitted by the NDPA, such as
          adequacy decisions or contractual protections.
        </p>
      </section>
      <section>
        <h2>How long we keep it</h2>
        <ul>
          <li>Account data: while your account is open; removed or anonymised when you delete it.</li>
          <li>Order and payment records: as long as tax and accounting law requires (currently up to 6 years).</li>
          <li>Runner location history: kept only as long as needed to resolve disputes about a job, then deleted.</li>
          <li>Identity documents: until verification ends plus any period the law requires.</li>
        </ul>
      </section>
      <section>
        <h2>Your rights</h2>
        <ul>
          <li>Access and export your data — use “Export my data” in your profile.</li>
          <li>Correct inaccurate data — edit it in your profile or contact us.</li>
          <li>Delete your account — use “Delete account” in your profile.</li>
          <li>Object to or restrict some processing, and withdraw consent.</li>
          <li>Complain to the Nigeria Data Protection Commission (NDPC).</li>
        </ul>
      </section>
      <section>
        <h2>Contact our Data Protection Officer</h2>
        <p>[DPO NAME AND EMAIL – TO BE CONFIRMED]</p>
      </section>
    </LegalPage>
  );
}
