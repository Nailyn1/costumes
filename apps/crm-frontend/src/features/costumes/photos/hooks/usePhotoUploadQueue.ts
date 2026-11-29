import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { costumePhotoService } from "../services/costumePhotos.service";
import { compressImage } from "../utils/compressImage";
import { PhotoUploadQueue } from "../utils/PhotoUploadQueue";
import { useInvalidateCostumePhotos } from "./useCostumePhotos";

// Неудачные кадры остаются доступны при повторном открытии костюма в этой сессии.
// WeakMap изолирует очереди между QueryClient (в том числе между тестами).
const queues = new WeakMap<QueryClient, Map<number, PhotoUploadQueue>>();

/**
 * Очередь загрузки фото костюма. `costumeId` может быть `null` — костюм ещё не создан:
 * сжатые кадры ждут в памяти и уходят, как только он появится.
 */
export function usePhotoUploadQueue(costumeId: number | null | undefined) {
  const invalidate = useInvalidateCostumePhotos();
  const queryClient = useQueryClient();
  const pool = useMemo(() => {
    let current = queues.get(queryClient);
    if (!current) { current = new Map(); queues.set(queryClient, current); }
    return current;
  }, [queryClient]);
  const queue = useMemo(
    () => {
      const existing = costumeId == null ? undefined : pool.get(costumeId);
      if (existing) return existing;
      const created = new PhotoUploadQueue({
        compress: compressImage,
        upload: (id, photo) => costumePhotoService.upload(id, photo),
        onUploaded: invalidate,
      });
      if (costumeId != null) pool.set(costumeId, created);
      return created;
    },
    [costumeId, pool, invalidate],
  );

  useEffect(() => {
    if (costumeId != null) queue.setCostumeId(costumeId);
  }, [queue, costumeId]);

  useEffect(() => () => queue.shutdown(), [queue]);

  const items = useSyncExternalStore(queue.subscribe, queue.getItems);
  const total = items.length;
  const done = items.filter((item) => item.status === "done").length;
  const failed = items.filter((item) => item.status === "error").length;

  return {
    items,
    total,
    done,
    failed,
    retryableFailed: items.filter((item) => item.status === "error" && item.canRetry).length,
    pending: total - done - failed,
    /** Костюм создан: кадры уходят сразу, ещё до перерисовки (форма может закрыться). */
    start: (id: number) => { pool.set(id, queue); queue.setCostumeId(id); },
    add: (sources: ImageBitmapSource[]) => sources.forEach((source) => queue.add(source)),
    remove: (id: number) => queue.remove(id),
    retryFailed: () => queue.retryFailed(),
    clearDone: () => queue.clearDone(),
  };
}
