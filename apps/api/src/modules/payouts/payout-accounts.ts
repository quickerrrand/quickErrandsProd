import { BadRequestException } from "@nestjs/common";
import { EntityManager, In } from "typeorm";
import { PaystackService } from "../payments/paystack.service";
import { PayeeType, PayoutAccount } from "./entities/payout-account.entity";
import { Payout, PayoutStatus } from "./entities/payout.entity";

export const PAYOUT_ACCOUNT_CHANGE_HOLD_MS = 48 * 60 * 60 * 1000;

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 2));

/** True when the bank-verified name shares at least one word with any of the profile names. */
export function namesMatch(bankName: string, ...profileNames: Array<string | null | undefined>): boolean {
  const bank = words(bankName);
  return profileNames.some((n) => n && [...words(n)].some((w) => bank.has(w)));
}

/** Resolves the account holder with the bank (Paystack) and registers a transfer recipient. No money moves. */
export async function verifyBankAccount(
  paystack: PaystackService,
  bankCode: string,
  accountNumber: string,
  ...profileNames: Array<string | null | undefined>
): Promise<{ accountName: string; recipientCode: string; nameMatches: boolean }> {
  const { accountName } = await paystack.resolveAccount(accountNumber, bankCode).catch(() => {
    throw new BadRequestException("Could not verify this bank account; check the bank and account number");
  });
  const { recipientCode } = await paystack.createTransferRecipient(accountName, accountNumber, bankCode);
  return { accountName, recipientCode, nameMatches: namesMatch(accountName, ...profileNames) };
}

/**
 * Saves the payee's payout account and restarts the 48h change hold. Open payouts not yet sent are
 * re-pointed to the new recipient and HELD, so a hijacked session cannot redirect money already queued.
 */
export async function savePayoutAccount(
  em: EntityManager,
  ownerType: PayeeType,
  ownerId: string,
  input: { bankCode: string; accountNumber: string; accountName: string; recipientCode: string; nameMatches: boolean },
): Promise<PayoutAccount> {
  const now = new Date();
  await em.query(
    `INSERT INTO payout_accounts (owner_type, owner_id, bank_code, account_last4, account_name, recipient_code, name_matches, changed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (owner_type, owner_id) DO UPDATE SET bank_code = EXCLUDED.bank_code, account_last4 = EXCLUDED.account_last4,
       account_name = EXCLUDED.account_name, recipient_code = EXCLUDED.recipient_code, name_matches = EXCLUDED.name_matches,
       changed_at = EXCLUDED.changed_at, updated_at = NOW()`,
    [ownerType, ownerId, input.bankCode, input.accountNumber.slice(-4), input.accountName.slice(0, 128), input.recipientCode, input.nameMatches, now],
  );
  await em.update(
    Payout,
    { ownerType, ownerId, status: In([PayoutStatus.PENDING, PayoutStatus.HELD]) },
    { recipientCode: input.recipientCode, status: PayoutStatus.HELD, holdReason: "Payout account changed; 48h hold" },
  );
  return em.findOneOrFail(PayoutAccount, { where: { ownerType, ownerId } });
}

export function publicPayoutAccount(a: PayoutAccount | null) {
  if (!a) return null;
  return {
    bankCode: a.bankCode,
    accountLast4: a.accountLast4,
    accountName: a.accountName,
    nameMatches: a.nameMatches,
    changedAt: a.changedAt,
    payoutsHeldUntil: new Date(new Date(a.changedAt).getTime() + PAYOUT_ACCOUNT_CHANGE_HOLD_MS),
  };
}
