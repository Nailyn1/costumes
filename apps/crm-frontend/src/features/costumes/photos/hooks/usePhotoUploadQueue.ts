import { useEffect, useMemo, useSyncExternalStore } from "react";
import { costumePhotoService } from "../services/costumePhotos.service";
import { compressImage } from "../utils/compressImage";
import { PhotoUploadQueue } from "../utils/PhotoUploadQueue";
import { useInvalidateCostumePhotos } from "./useCostumePhotos";

/**
 * Очередь загрузки фото костюма. `costumeId` может быть `null` — костюм ещё не создан:
 * сжатые кадры ждут в памяти и уходят, как только он появится.
 */
export function usePhotoUploadQueue(costumeId: number | null | undefined) {
  const invalidate = useInvalidateCostumePhotos();
  const queue = useMemo(
    () =>
      new PhotoUploadQueue({
        compress: compressImage,
        upload: (id, photo) => costumePhotoService.upload(id, photo),
        onUploaded: invalidate,
      }),
    // очередь живёт, пока живёт компонент; invalidate стабилен по поведению
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    queue.setCostumeId(costumeId ?? null);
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
    pending: total - done - failed,
    add: (sources: ImageBitmapSource[]) => sources.forEach((source) => queue.add(source)),
    remove: (id: number) => queue.remove(id),
    retryFailed: () => queue.retryFailed(),
    clearDone: () => queue.clearDone(),
  };
}
