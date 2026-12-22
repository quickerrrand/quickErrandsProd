import {
  Controller,
  Get,
  Post,
  Delete,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from "@nestjs/swagger";
import { CampusService, Landmark } from "./campus.service";
import { Campus } from "./entities/campus.entity";
import { SavedLocation } from "./entities/saved-location.entity";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/roles.decorator";
import { Type } from "class-transformer";
import { IsBoolean, IsLatitude, IsLongitude, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";

export class CreateSavedLocationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  label!: string;

  @IsUUID()
  campusId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  addressText!: string;

  @IsLatitude()
  latitude!: number;

  @IsLongitude()
  longitude!: number;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  accessNotes?: string;

  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;
}

export class UpdateSavedLocationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  @IsOptional()
  label?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  @IsOptional()
  addressText?: string;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  accessNotes?: string;

  @IsLatitude()
  @IsOptional()
  latitude?: number;

  @IsLongitude()
  @IsOptional()
  longitude?: number;
}

export class LocateCampusQueryDto {
  @Type(() => Number)
  @IsLatitude()
  lat!: number;

  @Type(() => Number)
  @IsLongitude()
  lng!: number;
}

@ApiTags("Campuses & Saved Locations")
@Controller()
export class CampusController {
  constructor(private readonly campusService: CampusService) {}

  @Public()
  @Get("campuses")
  @ApiOperation({ summary: "List active campuses" })
  @ApiResponse({ status: 200, description: "Active campuses list" })
  async listCampuses(): Promise<Campus[]> {
    return this.campusService.listCampuses();
  }

  @Public()
  @Get("campuses/:code/landmarks")
  @ApiOperation({ summary: "Get curated landmarks for a campus" })
  async getLandmarks(@Param("code") code: string): Promise<Landmark[]> {
    return this.campusService.getLandmarks(code);
  }

  @Public()
  @Get("campuses/locate")
  @ApiOperation({ summary: "Locate campus by GPS coordinates using PostGIS containment" })
  async locateCampus(@Query() query: LocateCampusQueryDto): Promise<{ campus: Campus | null }> {
    const campus = await this.campusService.locateCampus(query.lat, query.lng);
    return { campus };
  }

  @Get("users/me/addresses")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "List saved delivery locations for current user" })
  async listSavedLocations(@CurrentUser("id") accountId: string): Promise<SavedLocation[]> {
    return this.campusService.listSavedLocations(accountId);
  }

  @Post("users/me/addresses")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create a new saved delivery location" })
  async createSavedLocation(
    @CurrentUser("id") accountId: string,
    @Body() dto: CreateSavedLocationDto,
  ): Promise<SavedLocation> {
    return this.campusService.createSavedLocation(accountId, dto);
  }

  @Patch("users/me/addresses/:id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Edit a saved delivery location (coordinates must stay inside its campus)" })
  async updateSavedLocation(
    @CurrentUser("id") accountId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateSavedLocationDto,
  ): Promise<SavedLocation> {
    return this.campusService.updateSavedLocation(accountId, id, dto);
  }

  @Post("users/me/addresses/:id/default")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Make this the single default delivery location" })
  async setDefaultSavedLocation(
    @CurrentUser("id") accountId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SavedLocation> {
    return this.campusService.setDefaultSavedLocation(accountId, id);
  }

  @Delete("users/me/addresses/:id")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Delete a saved delivery location" })
  async deleteSavedLocation(
    @CurrentUser("id") accountId: string,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.campusService.deleteSavedLocation(accountId, id);
  }
}
