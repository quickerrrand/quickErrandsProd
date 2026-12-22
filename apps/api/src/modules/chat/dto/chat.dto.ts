import { IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class SendMessageDto {
  @ApiProperty({ example: "I am downstairs at the lobby", maxLength: 2000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  messageText!: string;

  @ApiPropertyOptional({ description: "Key returned by POST /uploads/presign with purpose CHAT_ATTACHMENT" })
  @IsString()
  @IsOptional()
  @MaxLength(255)
  attachmentKey?: string;
}
