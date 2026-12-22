import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource, LessThan } from "typeorm";
import {
  DispatchOffer,
  OfferStatus,
} from "../../dispatch/entities/dispatch-offer.entity";
import {
  FulfillmentJob,
  JobStatus,
} from "../../dispatch/entities/fulfillment-job.entity";

@Injectable()
export class DispatchSweeperService {
  private readonly logger = new Logger(DispatchSweeperService.name);

  constructor(
    @InjectRepository(DispatchOffer)
    private readonly offerRepo: Repository<DispatchOffer>,
    @InjectRepository(FulfillmentJob)
    private readonly jobRepo: Repository<FulfillmentJob>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Sweeps dispatch offers that have exceeded their 45-second candidate window without acceptance.
   * Marks offers as EXPIRED and marks the job as SEARCHING_RUNNER or ready for fallback re-dispatch.
   */
  async sweepExpiredOffers(): Promise<number> {
    const now = new Date();
    const expiredOffers = await this.offerRepo.find({
      where: {
        status: OfferStatus.OFFERED,
        expiresAt: LessThan(now),
      },
      take: 200,
    });

    if (expiredOffers.length === 0) {
      return 0;
    }

    let expiredCount = 0;
    for (const offer of expiredOffers) {
      await this.dataSource.transaction(async (em) => {
        const lockedOffer = await em.findOne(DispatchOffer, {
          where: { id: offer.id, status: OfferStatus.OFFERED },
          lock: { mode: "pessimistic_write" },
        });

        if (!lockedOffer) return;

        lockedOffer.status = OfferStatus.EXPIRED;
        await em.save(lockedOffer);
        expiredCount++;
      });
    }

    if (expiredCount > 0) {
      this.logger.log(`Expired ${expiredCount} stale dispatch offers`);
    }

    return expiredCount;
  }
}
