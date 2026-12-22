import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";
import { Campus } from "./entities/campus.entity";
import { ServiceZone } from "./entities/service-zone.entity";
import { SavedLocation } from "./entities/saved-location.entity";

export interface Landmark {
  id: string;
  name: string;
  category: "hostel" | "faculty" | "gate" | "library" | "admin" | "sports" | "commercial";
  latitude: number;
  longitude: number;
  popularDropoff?: boolean;
}

export const ABU_SAMARU_LANDMARKS: Landmark[] = [
  { id: "senate", name: "Senate Building (Main Admin)", category: "admin", latitude: 11.152345, longitude: 7.648123 },
  { id: "kil", name: "Kashim Ibrahim Library (KIL)", category: "library", latitude: 11.153456, longitude: 7.649234 },
  { id: "danfodio", name: "Danfodio Hall (Male)", category: "hostel", latitude: 11.154567, longitude: 7.646789, popularDropoff: true },
  { id: "icohs", name: "ICOHS (Alexander Hall)", category: "hostel", latitude: 11.151234, longitude: 7.645678, popularDropoff: true },
  { id: "ribadu", name: "Ribadu Hall (Female)", category: "hostel", latitude: 11.156789, longitude: 7.648901, popularDropoff: true },
  { id: "suleiman", name: "Suleiman Hall", category: "hostel", latitude: 11.155678, longitude: 7.64789, popularDropoff: true },
  { id: "aminadada", name: "Amina / Dada Hall", category: "hostel", latitude: 11.15789, longitude: 7.649012, popularDropoff: true },
  { id: "eng", name: "Faculty of Engineering", category: "faculty", latitude: 11.150123, longitude: 7.651234 },
  { id: "science", name: "Faculty of Science", category: "faculty", latitude: 11.15189, longitude: 7.650123 },
  { id: "arts", name: "Faculty of Arts", category: "faculty", latitude: 11.153123, longitude: 7.652345 },
  { id: "vet", name: "Faculty of Veterinary Medicine", category: "faculty", latitude: 11.148901, longitude: 7.64789 },
  { id: "main-gate", name: "Samaru Main Gate (Sokoto Rd)", category: "gate", latitude: 11.146789, longitude: 7.644567 },
  { id: "north-gate", name: "North Gate (Bafra)", category: "gate", latitude: 11.158901, longitude: 7.643456 },
  { id: "sports-complex", name: "ABU Sports Complex / Gym", category: "sports", latitude: 11.154123, longitude: 7.653456 },
  { id: "community-bank", name: "ABU Microfinance / Commercial Area", category: "commercial", latitude: 11.151567, longitude: 7.647234, popularDropoff: true },
];

export const ABU_KONGO_LANDMARKS: Landmark[] = [
  { id: "kongo-admin", name: "Kongo Administrative Block", category: "admin", latitude: 11.082345, longitude: 7.712345 },
  { id: "law", name: "Faculty of Law", category: "faculty", latitude: 11.083456, longitude: 7.713456 },
  { id: "admin-faculty", name: "Faculty of Administration", category: "faculty", latitude: 11.084567, longitude: 7.714567 },
  { id: "kongo-hostel-male", name: "Ali Akilu Hall", category: "hostel", latitude: 11.085678, longitude: 7.711234, popularDropoff: true },
  { id: "kongo-hostel-female", name: "Queen Amina Hall (Kongo)", category: "hostel", latitude: 11.086789, longitude: 7.712345, popularDropoff: true },
  { id: "kongo-gate", name: "Kongo Main Gate", category: "gate", latitude: 11.081234, longitude: 7.710123 },
];

const CAMPUS_LANDMARKS: Record<string, Landmark[]> = {
  ABU_SAMARU: ABU_SAMARU_LANDMARKS,
  ABU_KONGO: ABU_KONGO_LANDMARKS,
};

@Injectable()
export class CampusService {
  constructor(
    @InjectRepository(Campus)
    private readonly campusRepo: Repository<Campus>,
    @InjectRepository(ServiceZone)
    private readonly zoneRepo: Repository<ServiceZone>,
    @InjectRepository(SavedLocation)
    private readonly savedLocationRepo: Repository<SavedLocation>,
  ) {}

  async listCampuses(): Promise<Campus[]> {
    return this.campusRepo.find({
      where: { isActive: true },
      order: { name: "ASC" },
    });
  }

  async getLandmarks(campusCode: string): Promise<Landmark[]> {
    const landmarks = CAMPUS_LANDMARKS[campusCode.toUpperCase()];
    if (!landmarks) throw new NotFoundException("Campus not found");
    return landmarks;
  }

  async locateCampus(latitude: number, longitude: number): Promise<Campus | null> {
    const query = `
      SELECT id, name, code, is_active
      FROM campuses
      WHERE is_active = TRUE
        AND ST_Contains(boundary, ST_SetSRID(ST_Point($2, $1), 4326))
      LIMIT 1;
    `;
    const rows = await this.campusRepo.query(query, [latitude, longitude]);
    return rows && rows.length > 0 ? (rows[0] as Campus) : null;
  }

  async listSavedLocations(accountId: string): Promise<SavedLocation[]> {
    return this.savedLocationRepo.find({
      where: { accountId },
      relations: ["campus"],
      order: { isDefault: "DESC", createdAt: "DESC" },
    });
  }

  async createSavedLocation(
    accountId: string,
    data: {
      label: string;
      campusId: string;
      addressText: string;
      latitude: number;
      longitude: number;
      accessNotes?: string;
      isDefault?: boolean;
    },
  ): Promise<SavedLocation> {
    return this.savedLocationRepo.manager.transaction(async (em) => {
      await this.assertInsideActiveCampus(em, data.campusId, data.latitude, data.longitude);

      const isDefault = data.isDefault === true;
      if (isDefault) {
        await em.update(SavedLocation, { accountId, isDefault: true }, { isDefault: false });
      }

      return em.save(
        SavedLocation,
        em.create(SavedLocation, {
          accountId,
          label: data.label.trim(),
          campusId: data.campusId,
          addressText: data.addressText.trim(),
          location: { type: "Point", coordinates: [data.longitude, data.latitude] },
          accessNotes: data.accessNotes?.trim(),
          isDefault,
        }),
      );
    });
  }

  /** The point must fall inside an active campus boundary (PostGIS), so dispatch never gets an off-campus drop-off. */
  private async assertInsideActiveCampus(em: EntityManager, campusId: string, latitude: number, longitude: number): Promise<void> {
    const rows: Array<{ inside: boolean; is_active: boolean }> = await em.query(
      `SELECT is_active, ST_Contains(boundary, ST_SetSRID(ST_Point($2, $3), 4326)) AS inside
         FROM campuses WHERE id = $1`,
      [campusId, longitude, latitude],
    );
    if (rows.length === 0 || !rows[0].is_active) {
      throw new NotFoundException("Campus not found");
    }
    if (!rows[0].inside) {
      throw new BadRequestException("This location is outside the selected campus");
    }
  }

  async updateSavedLocation(
    accountId: string,
    locationId: string,
    data: { label?: string; addressText?: string; accessNotes?: string; latitude?: number; longitude?: number },
  ): Promise<SavedLocation> {
    if ((data.latitude === undefined) !== (data.longitude === undefined)) {
      throw new BadRequestException("latitude and longitude must be provided together");
    }
    return this.savedLocationRepo.manager.transaction(async (em) => {
      const location = await em.findOne(SavedLocation, {
        where: { id: locationId, accountId },
        lock: { mode: "pessimistic_write" },
      });
      if (!location) throw new NotFoundException("Saved location not found");
      if (data.latitude !== undefined && data.longitude !== undefined) {
        await this.assertInsideActiveCampus(em, location.campusId, data.latitude, data.longitude);
        location.location = { type: "Point", coordinates: [data.longitude, data.latitude] };
      }
      if (data.label !== undefined) location.label = data.label.trim();
      if (data.addressText !== undefined) location.addressText = data.addressText.trim();
      if (data.accessNotes !== undefined) location.accessNotes = data.accessNotes.trim();
      return em.save(SavedLocation, location);
    });
  }

  async setDefaultSavedLocation(accountId: string, locationId: string): Promise<SavedLocation> {
    return this.savedLocationRepo.manager.transaction(async (em) => {
      const location = await em.findOne(SavedLocation, {
        where: { id: locationId, accountId },
        lock: { mode: "pessimistic_write" },
      });
      if (!location) throw new NotFoundException("Saved location not found");
      await em.update(SavedLocation, { accountId, isDefault: true }, { isDefault: false });
      location.isDefault = true;
      return em.save(SavedLocation, location);
    });
  }

  async deleteSavedLocation(accountId: string, locationId: string): Promise<void> {
    const result = await this.savedLocationRepo.delete({ id: locationId, accountId });
    if (!result.affected) throw new NotFoundException("Saved location not found");
  }
}
