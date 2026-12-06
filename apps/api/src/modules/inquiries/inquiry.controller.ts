import {
  Controller,
  Get,
  Post,
  Param,
  Body,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { InquiryService } from "./inquiry.service";
import { VendorInquiry } from "./entities/vendor-inquiry.entity";
import { RecordInquiryMessageDto, VendorReplyDto, VendorQuoteDto } from "./dto/inquiry.dto";
import { Public } from "../../common/decorators/roles.decorator";

@ApiTags("Store & Vendor Inquiries")
@Controller("inquiries")
export class InquiryController {
  constructor(private readonly inquiryService: InquiryService) {}

  @Public()
  @Post("message")
  @ApiOperation({ summary: "Record a buyer inquiry message to a vendor" })
  @ApiResponse({ status: 201, description: "Message recorded in inquiry channel" })
  async recordBuyerMessage(
    @Body() dto: RecordInquiryMessageDto,
  ): Promise<VendorInquiry> {
    return this.inquiryService.recordBuyerMessage(dto);
  }

  @Public()
  @Get("vendor/:vendorId")
  @ApiOperation({ summary: "List inquiries for a vendor workspace" })
  async listVendorInquiries(
    @Param("vendorId") vendorId: string,
  ): Promise<VendorInquiry[]> {
    return this.inquiryService.listInquiriesByVendor(vendorId);
  }

  @Public()
  @Get("conversation/:conversationId")
  @ApiOperation({ summary: "Get inquiry details by conversation identifier" })
  async getInquiryByConversation(
    @Param("conversationId") conversationId: string,
  ): Promise<VendorInquiry | null> {
    return this.inquiryService.getInquiryByConversation(conversationId);
  }

  @Public()
  @Post(":id/reply")
  @ApiOperation({ summary: "Vendor replies to an inquiry" })
  async recordVendorReply(
    @Param("id") id: string,
    @Body() dto: VendorReplyDto,
  ): Promise<VendorInquiry> {
    return this.inquiryService.recordVendorReply(id, dto.text);
  }

  @Public()
  @Post(":id/quote")
  @ApiOperation({ summary: "Vendor sends structured quote for buyer approval" })
  async recordVendorQuote(
    @Param("id") id: string,
    @Body() dto: VendorQuoteDto,
  ): Promise<VendorInquiry> {
    return this.inquiryService.recordVendorQuote(id, dto);
  }

  @Public()
  @Post(":id/approve-quote")
  @ApiOperation({ summary: "Buyer approves structured quote" })
  async approveQuote(
    @Param("id") id: string,
  ): Promise<VendorInquiry> {
    return this.inquiryService.approveQuote(id);
  }
}
