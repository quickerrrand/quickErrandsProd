import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { InquiryService, InquiryView } from "./inquiry.service";
import { RecordInquiryMessageDto, VendorReplyDto, VendorQuoteDto } from "./dto/inquiry.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";

type AuthUser = { id: string; roles: string[] };

@ApiTags("Store & Vendor Inquiries")
@Controller("inquiries")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class InquiryController {
  constructor(private readonly inquiryService: InquiryService) {}

  @Post("message")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Buyer sends an inquiry message to a vendor" })
  @ApiResponse({ status: 201, description: "Message recorded in inquiry channel" })
  recordBuyerMessage(@CurrentUser("id") buyerId: string, @Body() dto: RecordInquiryMessageDto): Promise<InquiryView> {
    return this.inquiryService.recordBuyerMessage(buyerId, dto);
  }

  @Get("vendor/:vendorId")
  @ApiOperation({ summary: "List inquiries for a vendor workspace (vendor members only)" })
  listVendorInquiries(@Param("vendorId") vendorId: string, @CurrentUser() user: AuthUser): Promise<InquiryView[]> {
    return this.inquiryService.listInquiriesByVendor(vendorId, user);
  }

  @Get("conversation/:conversationId")
  @ApiOperation({ summary: "Get an inquiry by conversation id (its buyer or vendor members only)" })
  async getInquiryByConversation(
    @Param("conversationId") conversationId: string,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ): Promise<void> {
    // Explicit res.json: Nest sends an empty body for a null return, which is not valid JSON for clients.
    res.status(200).json(await this.inquiryService.getInquiryByConversation(conversationId, user));
  }

  @Post(":id/reply")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: "Vendor replies to an inquiry" })
  recordVendorReply(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: VendorReplyDto,
    @CurrentUser() user: AuthUser,
  ): Promise<InquiryView> {
    return this.inquiryService.recordVendorReply(id, dto.text, user);
  }

  @Post(":id/quote")
  @ApiOperation({ summary: "Vendor (manager or owner) sends a structured quote for buyer approval" })
  recordVendorQuote(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: VendorQuoteDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ): Promise<InquiryView> {
    return this.inquiryService.recordVendorQuote(id, dto, user, { ip: req.ip, userAgent: req.get("user-agent") });
  }

  @Post(":id/approve-quote")
  @ApiOperation({ summary: "Buyer approves the vendor's current, unexpired quote" })
  approveQuote(@Param("id", ParseUUIDPipe) id: string, @CurrentUser("id") buyerId: string): Promise<InquiryView> {
    return this.inquiryService.approveQuote(id, buyerId);
  }
}
