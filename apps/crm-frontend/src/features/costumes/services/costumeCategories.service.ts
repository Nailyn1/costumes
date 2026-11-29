import type {
  CreateCostumeCategoryRequestDto,
  UpdateCostumeCategoryRequestDto,
} from "@costumes/shared";
import { apiClient } from "src/services/apiClient";

export const costumeCategoryService = {
  list() {
    return apiClient.get("/costume-categories");
  },
  create(data: CreateCostumeCategoryRequestDto) {
    return apiClient.post("/costume-categories", { body: data });
  },
  update(categoryId: number, data: UpdateCostumeCategoryRequestDto) {
    return apiClient.patch("/costume-categories/{categoryId}", {
      path: { categoryId },
      body: data,
    });
  },
  remove(categoryId: number) {
    return apiClient.delete("/costume-categories/{categoryId}", { path: { categoryId } });
  },
};
