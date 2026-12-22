import { apiClient } from "./api-client";

export interface CampusDto {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  boundary?: {
    type: "Polygon";
    coordinates: number[][][];
  };
}

export interface LandmarkDto {
  id: string;
  name: string;
  category: string;
  location: {
    type: "Point";
    coordinates: [number, number]; // [lng, lat]
  };
}

export interface SavedAddressDto {
  id: string;
  label: string;
  addressText: string;
  landmark?: string;
  deliveryInstructions?: string;
  accessNotes?: string | null;
  latitude: number;
  longitude: number;
  isDefault: boolean;
}

export interface CreateAddressDto {
  label: string;
  addressText: string;
  campusId?: string;
  landmark?: string;
  deliveryInstructions?: string;
  accessNotes?: string;
  latitude: number;
  longitude: number;
  isDefault?: boolean;
}

export interface UpdateAddressDto {
  label?: string;
  addressText?: string;
  accessNotes?: string;
  /** Send latitude and longitude together. */
  latitude?: number;
  longitude?: number;
}

export const campusApi = {
  async listCampuses(): Promise<CampusDto[]> {
    return apiClient<CampusDto[]>("/campuses");
  },

  async getLandmarks(campusCode: string): Promise<LandmarkDto[]> {
    return apiClient<LandmarkDto[]>(`/campuses/${encodeURIComponent(campusCode)}/landmarks`);
  },

  async locateCampus(latitude: number, longitude: number): Promise<CampusDto | null> {
    const res = await apiClient<{ campus: CampusDto | null }>(`/campuses/locate?lat=${latitude}&lng=${longitude}`);
    return res?.campus ?? null;
  },

  async listSavedAddresses(): Promise<SavedAddressDto[]> {
    return apiClient<SavedAddressDto[]>("/users/me/addresses");
  },

  async createSavedAddress(dto: CreateAddressDto): Promise<SavedAddressDto> {
    const campusId = dto.campusId || "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01";
    const accessNotes =
      dto.accessNotes ||
      [dto.landmark, dto.deliveryInstructions].filter(Boolean).join(" · ") ||
      undefined;
    return apiClient<SavedAddressDto>("/users/me/addresses", {
      method: "POST",
      body: JSON.stringify({ ...dto, campusId, accessNotes }),
    });
  },

  /** Coordinates must stay inside the address's campus; the server rejects anything outside. */
  async updateSavedAddress(id: string, dto: UpdateAddressDto): Promise<SavedAddressDto> {
    return apiClient<SavedAddressDto>(`/users/me/addresses/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(dto),
    });
  },

  async setDefaultSavedAddress(id: string): Promise<SavedAddressDto> {
    return apiClient<SavedAddressDto>(`/users/me/addresses/${encodeURIComponent(id)}/default`, { method: "POST" });
  },

  async deleteSavedAddress(id: string): Promise<void> {
    await apiClient(`/users/me/addresses/${id}`, {
      method: "DELETE",
    });
  },
};
