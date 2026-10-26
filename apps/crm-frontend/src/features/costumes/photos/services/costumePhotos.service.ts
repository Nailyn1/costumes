import { apiClient } from "src/services/apiClient";
import type { CompressedPhoto } from "../utils/compressImage";

export const costumePhotoService = {
  list(costumeId: number) {
    return apiClient.get("/costumes/{costumeId}/photos", { path: { costumeId } });
  },
  upload(costumeId: number, photo: CompressedPhoto) {
    return apiClient.post("/costumes/{costumeId}/photos", {
      path: { costumeId },
      body: {
        image: photo.image,
        thumb: photo.thumb,
        width: photo.width,
        height: photo.height,
      },
    });
  },
  remove(costumeId: number, photoId: number) {
    return apiClient.delete("/costumes/{costumeId}/photos/{photoId}", {
      path: { costumeId, photoId },
    });
  },
  reorder(costumeId: number, photoIds: number[]) {
    return apiClient.patch("/costumes/{costumeId}/photos/order", {
      path: { costumeId },
      body: { photoIds },
    });
  },
};
