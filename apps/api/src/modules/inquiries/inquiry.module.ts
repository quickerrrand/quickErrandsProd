import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { VendorInquiry } from "./entities/vendor-inquiry.entity";
import { InquiryService } from "./inquiry.service";
import { InquiryController } from "./inquiry.controller";

@Module({
  imports: [TypeOrmModule.forFeature([VendorInquiry])],
  controllers: [InquiryController],
  providers: [InquiryService],
  exports: [InquiryService],
})
export class InquiryModule {}
