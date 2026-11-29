import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { costumesKeys } from "../../hooks/useCostumes";
import { costumePhotoService } from "../services/costumePhotos.service";

export const costumePhotosKeys = {
  list: (costumeId: number) => ["costumes", "photos", costumeId] as const,
};

/** Список фото костюма грузится только по требованию (`enabled`) — не вместе со списками. */
export function useCostumePhotos(costumeId: number | null | undefined, enabled = true) {
  return useQuery({
    queryKey: costumePhotosKeys.list(costumeId ?? 0),
    queryFn: () => costumePhotoService.list(costumeId as number),
    enabled: enabled && !!costumeId,
  });
}

/** Обновляет всё, где виден список фото или обложка костюма. */
export function useInvalidateCostumePhotos() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: costumesKeys.all });
    void queryClient.invalidateQueries({ queryKey: ["visits"] });
    void queryClient.invalidateQueries({ queryKey: ["visit"] });
  }, [queryClient]);
}

export function useDeleteCostumePhoto(costumeId: number) {
  const invalidate = useInvalidateCostumePhotos();
  return useMutation({
    mutationFn: (photoId: number) => costumePhotoService.remove(costumeId, photoId),
    onSuccess: () => invalidate(),
  });
}

export function useReorderCostumePhotos(costumeId: number) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateCostumePhotos();
  return useMutation({
    mutationFn: (photoIds: number[]) => costumePhotoService.reorder(costumeId, photoIds),
    onSuccess: (photos) => {
      queryClient.setQueryData(costumePhotosKeys.list(costumeId), photos);
      invalidate();
    },
  });
}
