import { Repository, DataSource } from "typeorm";
import { EntityManager } from "typeorm";
import { Order } from "../orders/entities/order.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { RunnerProfile } from "../runners/entities/runner-profile.entity";
import { LedgerAccount, LedgerAccountType } from "./entities/ledger-account.entity";
import { JournalTransaction } from "./entities/journal-transaction.entity";
import { JournalPosting } from "./entities/journal-posting.entity";
export interface OrderPaymentAllocation {
    orderId: string;
    subtotalKobo: number;
    deliveryFeeKobo: number;
    serviceFeeKobo: number;
    packagingFeeKobo: number;
    tipKobo: number;
    totalKobo: number;
    vendorId?: string;
    runnerId?: string;
}
export declare class LedgerService {
    private readonly accountRepo;
    private readonly transactionRepo;
    private readonly postingRepo;
    private readonly orderRepo;
    private readonly vendorRepo;
    private readonly runnerRepo;
    private readonly dataSource;
    private readonly logger;
    private readonly VENDOR_COMMISSION_PERCENT;
    private readonly PLATFORM_DELIVERY_CUT_PERCENT;
    constructor(accountRepo: Repository<LedgerAccount>, transactionRepo: Repository<JournalTransaction>, postingRepo: Repository<JournalPosting>, orderRepo: Repository<Order>, vendorRepo: Repository<Vendor>, runnerRepo: Repository<RunnerProfile>, dataSource: DataSource);
    getOrCreateAccount(accountType: LedgerAccountType, ownerId?: string, entityManager?: EntityManager): Promise<LedgerAccount>;
    recordOrderPayment(allocation: OrderPaymentAllocation, entityManager?: EntityManager): Promise<JournalTransaction>;
    getAccountBalance(accountId: string): Promise<number>;
    getBuyerActivity(actorId: string): Promise<{
        currency: "NGN";
        activities: Array<{
            orderId: string;
            orderNumber: string;
            amountKobo: number;
            status: "paid" | "pending" | "failed";
            occurredAt: Date;
        }>;
    }>;
    getVendorPayableActivity(actorId: string, vendorId: string): Promise<{
        currency: string;
        balanceKobo: number;
        entries: Array<{
            transactionId: string;
            referenceId: string;
            amountKobo: number;
            occurredAt: Date;
            description: string;
        }>;
    }>;
    getRunnerPayableActivity(actorId: string): Promise<{
        currency: string;
        balanceKobo: number;
        entries: Array<{
            transactionId: string;
            referenceId: string;
            amountKobo: number;
            occurredAt: Date;
            description: string;
        }>;
    }>;
    private getPayableActivity;
    private toActivityPaymentStatus;
}
