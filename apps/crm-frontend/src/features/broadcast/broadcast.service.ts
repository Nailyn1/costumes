import type { BroadcastRequestDto } from "@costumes/shared";
import { apiClient } from "src/services/apiClient";

export const broadcastService = {
  candidates: (date: string) =>
    apiClient.get("/broadcasts/early-pickup/candidates", { query: { date } }),
  active: (date: string) =>
    apiClient.get("/broadcasts/active", { query: { date } }),
  preview: (body: BroadcastRequestDto) =>
    apiClient.post("/broadcasts/early-pickup/preview", { body }),
  create: (body: BroadcastRequestDto) =>
    apiClient.post("/broadcasts", { body }),
  control(id: number, action: "pause" | "resume" | "stop") {
    if (action === "pause")
      return apiClient.post("/broadcasts/{id}/pause", { path: { id } });
    if (action === "resume")
      return apiClient.post("/broadcasts/{id}/resume", { path: { id } });
    return apiClient.post("/broadcasts/{id}/stop", { path: { id } });
  },
};
