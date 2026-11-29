import type {
  CreateCostumesRequestDto,
  UpdateCostumesRequestDto,
} from "@costumes/shared";
import type { GetParams } from "src/features/visits/services/visits.service";
import type { CostumeCatalogFilters } from "../types/costumeTypes";
import { apiClient } from "src/services/apiClient";

export const costumeService = {
  createCostume(data: CreateCostumesRequestDto) {
    return apiClient.post("/costumes", { body: data });
  },
  updateCostume(data: UpdateCostumesRequestDto, costumeId: number) {
    return apiClient.patch("/costumes/{costumeId}", { body: data, path: { costumeId } });
  },
  deleteCostume(costumeId: number) {
    return apiClient.delete("/costumes/{costumeId}", { path: { costumeId } });
  },
  searchCostumes(searchQuery: string, filters: CostumeCatalogFilters = {}) {
    return apiClient.get("/costumes/search", { query: { q: searchQuery, ...filters } });
  },
  searchAvailableCostumes(
    searchQuery: string,
    stardDate: string,
    endDate: string,
    excludeVisitId?: number,
    filters: CostumeCatalogFilters = {},
  ) {
    return apiClient.get("/costumes/search-available", {
      query: {
        q: searchQuery,
        startDate: stardDate,
        endDate: endDate,
        excludeVisitId,
        ...filters,
      },
    });
  },
  isAvailableCostume(costumeId: number) {
    return apiClient.get("/costumes/{costumeId}/availability", { path: { costumeId } });
  },
  getCostumesList(params?: GetParams & CostumeCatalogFilters) {
    return apiClient.get("/costumes/list", { query: params });
  },
};
