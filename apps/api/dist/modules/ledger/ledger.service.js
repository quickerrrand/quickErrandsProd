"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var LedgerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LedgerService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const order_entity_1 = require("../orders/entities/order.entity");
const payment_intent_entity_1 = require("../orders/entities/payment-intent.entity");
const vendor_entity_1 = require("../vendors/entities/vendor.entity");
const runner_profile_entity_1 = require("../runners/entities/runner-profile.entity");
const ledger_account_entity_1 = require("./entities/ledger-account.entity");
const journal_transaction_entity_1 = require("./entities/journal-transaction.entity");
const journal_posting_entity_1 = require("./entities/journal-posting.entity");
let LedgerService = LedgerService_1 = class LedgerService {
    accountRepo;
    transactionRepo;
    postingRepo;
    orderRepo;
    vendorRepo;
    runnerRepo;
    dataSource;
    logger = new common_1.Logger(LedgerService_1.name);
    VENDOR_COMMISSION_PERCENT = 0.10;
    PLATFORM_DELIVERY_CUT_PERCENT = 0.15;
    constructor(accountRepo, transactionRepo, postingRepo, orderRepo, vendorRepo, runnerRepo, dataSource) {
        this.accountRepo = accountRepo;
        this.transactionRepo = transactionRepo;
        this.postingRepo = postingRepo;
        this.orderRepo = orderRepo;
        this.vendorRepo = vendorRepo;
        this.runnerRepo = runnerRepo;
        this.dataSource = dataSource;
    }
    async getOrCreateAccount(accountType, ownerId, entityManager) {
        const accountRepo = entityManager
            ? entityManager.getRepository(ledger_account_entity_1.LedgerAccount)
            : this.accountRepo;
        let account = await accountRepo.findOne({
            where: { accountType, ownerId: ownerId ?? undefined },
        });
        if (!account) {
            account = accountRepo.create({
                accountType,
                ownerId,
                currency: "NGN",
                balanceKobo: 0,
            });
            account = await accountRepo.save(account);
        }
        return account;
    }
    async recordOrderPayment(allocation, entityManager) {
        const recordPayment = async (em) => {
            const vendorCommissionKobo = allocation.vendorId
                ? Math.round(allocation.subtotalKobo * this.VENDOR_COMMISSION_PERCENT)
                : 0;
            const vendorNetKobo = allocation.subtotalKobo + allocation.packagingFeeKobo - vendorCommissionKobo;
            const platformDeliveryCutKobo = Math.round(allocation.deliveryFeeKobo * this.PLATFORM_DELIVERY_CUT_PERCENT);
            const runnerNetDeliveryKobo = allocation.deliveryFeeKobo - platformDeliveryCutKobo;
            const runnerNetKobo = runnerNetDeliveryKobo + allocation.tipKobo;
            const platformNetKobo = allocation.serviceFeeKobo + vendorCommissionKobo + platformDeliveryCutKobo;
            const cashAccount = await this.getOrCreateAccount(ledger_account_entity_1.LedgerAccountType.CASH_GATEWAY_RECEIVABLE, undefined, em);
            const platformAccount = await this.getOrCreateAccount(ledger_account_entity_1.LedgerAccountType.PLATFORM_REVENUE, undefined, em);
            const vendorAccount = allocation.vendorId
                ? await this.getOrCreateAccount(ledger_account_entity_1.LedgerAccountType.VENDOR_PAYABLE, allocation.vendorId, em)
                : null;
            const runnerAccount = allocation.runnerId
                ? await this.getOrCreateAccount(ledger_account_entity_1.LedgerAccountType.RUNNER_PAYABLE, allocation.runnerId, em)
                : null;
            const postings = [];
            postings.push({
                accountId: cashAccount.id,
                entryType: journal_posting_entity_1.EntryType.DEBIT,
                amountKobo: allocation.totalKobo,
                currency: "NGN",
            });
            if (vendorAccount && vendorNetKobo > 0) {
                postings.push({
                    accountId: vendorAccount.id,
                    entryType: journal_posting_entity_1.EntryType.CREDIT,
                    amountKobo: vendorNetKobo,
                    currency: "NGN",
                });
            }
            if (runnerAccount && runnerNetKobo > 0) {
                postings.push({
                    accountId: runnerAccount.id,
                    entryType: journal_posting_entity_1.EntryType.CREDIT,
                    amountKobo: runnerNetKobo,
                    currency: "NGN",
                });
            }
            postings.push({
                accountId: platformAccount.id,
                entryType: journal_posting_entity_1.EntryType.CREDIT,
                amountKobo: platformNetKobo,
                currency: "NGN",
            });
            const totalDebits = postings
                .filter((p) => p.entryType === journal_posting_entity_1.EntryType.DEBIT)
                .reduce((sum, p) => sum + (p.amountKobo || 0), 0);
            const totalCredits = postings
                .filter((p) => p.entryType === journal_posting_entity_1.EntryType.CREDIT)
                .reduce((sum, p) => sum + (p.amountKobo || 0), 0);
            if (totalDebits !== totalCredits) {
                throw new common_1.InternalServerErrorException(`Unbalanced journal postings: Debits (${totalDebits} kobo) != Credits (${totalCredits} kobo)`);
            }
            const transaction = em.create(journal_transaction_entity_1.JournalTransaction, {
                referenceType: "ORDER_PAYMENT",
                referenceId: allocation.orderId,
                description: `Payment split for order ${allocation.orderId}`,
            });
            const savedTx = await em.save(transaction);
            for (const p of postings) {
                const posting = em.create(journal_posting_entity_1.JournalPosting, {
                    transactionId: savedTx.id,
                    accountId: p.accountId,
                    entryType: p.entryType,
                    amountKobo: p.amountKobo,
                    currency: "NGN",
                });
                await em.save(posting);
                const acc = await em.findOne(ledger_account_entity_1.LedgerAccount, {
                    where: { id: p.accountId },
                    lock: { mode: "pessimistic_write" },
                });
                if (acc) {
                    if (acc.accountType === ledger_account_entity_1.LedgerAccountType.CASH_GATEWAY_RECEIVABLE) {
                        acc.balanceKobo += p.entryType === journal_posting_entity_1.EntryType.DEBIT ? p.amountKobo : -p.amountKobo;
                    }
                    else {
                        acc.balanceKobo += p.entryType === journal_posting_entity_1.EntryType.CREDIT ? p.amountKobo : -p.amountKobo;
                    }
                    await em.save(acc);
                }
            }
            this.logger.log(`Recorded balanced double-entry transaction ${savedTx.id} for order ${allocation.orderId} (total: ${totalDebits} kobo)`);
            return savedTx;
        };
        return entityManager
            ? recordPayment(entityManager)
            : this.dataSource.transaction(recordPayment);
    }
    async getAccountBalance(accountId) {
        const acc = await this.accountRepo.findOne({ where: { id: accountId } });
        if (!acc)
            throw new common_1.NotFoundException(`Ledger account ${accountId} not found`);
        return acc.balanceKobo;
    }
    async getBuyerActivity(actorId) {
        const orders = await this.orderRepo.find({
            where: { buyerId: actorId },
            relations: ["paymentIntent"],
            order: { createdAt: "DESC" },
            take: 30,
        });
        return {
            currency: "NGN",
            activities: orders.map((order) => ({
                orderId: order.id,
                orderNumber: order.orderNumber,
                amountKobo: order.paymentIntent?.amountKobo ?? order.totalKobo,
                status: this.toActivityPaymentStatus(order.paymentIntent?.status),
                occurredAt: order.paymentIntent?.updatedAt ?? order.createdAt,
            })),
        };
    }
    async getVendorPayableActivity(actorId, vendorId) {
        const vendor = await this.vendorRepo.findOne({ where: { id: vendorId } });
        if (!vendor || vendor.ownerId !== actorId) {
            throw new common_1.ForbiddenException("Forbidden");
        }
        return this.getPayableActivity(ledger_account_entity_1.LedgerAccountType.VENDOR_PAYABLE, vendorId);
    }
    async getRunnerPayableActivity(actorId) {
        const runner = await this.runnerRepo.findOne({ where: { accountId: actorId } });
        if (!runner) {
            return { currency: "NGN", balanceKobo: 0, entries: [] };
        }
        return this.getPayableActivity(ledger_account_entity_1.LedgerAccountType.RUNNER_PAYABLE, runner.id);
    }
    async getPayableActivity(accountType, ownerId) {
        const account = await this.accountRepo.findOne({ where: { accountType, ownerId } });
        if (!account) {
            return { currency: "NGN", balanceKobo: 0, entries: [] };
        }
        const postings = await this.postingRepo.find({
            where: { accountId: account.id },
            relations: ["transaction"],
            order: { createdAt: "DESC" },
            take: 30,
        });
        return {
            currency: account.currency,
            balanceKobo: account.balanceKobo,
            entries: postings.map((posting) => ({
                transactionId: posting.transactionId,
                referenceId: posting.transaction.referenceId,
                amountKobo: posting.amountKobo,
                occurredAt: posting.createdAt,
                description: posting.transaction.description,
            })),
        };
    }
    toActivityPaymentStatus(status) {
        if (status === payment_intent_entity_1.PaymentStatus.PAID)
            return "paid";
        if (status === payment_intent_entity_1.PaymentStatus.FAILED)
            return "failed";
        return "pending";
    }
};
exports.LedgerService = LedgerService;
exports.LedgerService = LedgerService = LedgerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(ledger_account_entity_1.LedgerAccount)),
    __param(1, (0, typeorm_1.InjectRepository)(journal_transaction_entity_1.JournalTransaction)),
    __param(2, (0, typeorm_1.InjectRepository)(journal_posting_entity_1.JournalPosting)),
    __param(3, (0, typeorm_1.InjectRepository)(order_entity_1.Order)),
    __param(4, (0, typeorm_1.InjectRepository)(vendor_entity_1.Vendor)),
    __param(5, (0, typeorm_1.InjectRepository)(runner_profile_entity_1.RunnerProfile)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.DataSource])
], LedgerService);
//# sourceMappingURL=ledger.service.js.map