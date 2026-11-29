import { useState } from "react";
import { Stack } from "@mantine/core";
import { usePhotoUploadQueue } from "../hooks/usePhotoUploadQueue";
import { CostumeCamera } from "./CostumeCamera";
import { CostumePhotoStrip } from "./CostumePhotoStrip";

interface CostumePhotosBlockProps {
  costumeId: number;
  /** Из списка/заказа; фото, снятые прямо здесь, учитываются сверх него. */
  photoCount: number;
  thumbSize?: number;
}

/**
 * Лента фото костюма. Нет фото — кнопка «Добавить фото» открывает камеру (без блокировки
 * процесса); снятые кадры сразу уходят в загрузку и появляются в ленте.
 */
export function CostumePhotosBlock({ costumeId, photoCount, thumbSize }: CostumePhotosBlockProps) {
  const queue = usePhotoUploadQueue(costumeId);
  const [cameraOpened, setCameraOpened] = useState(false);

  return (
    <Stack gap={4}>
      <CostumePhotoStrip
        costumeId={costumeId}
        photoCount={Math.max(photoCount, queue.done)}
        thumbSize={thumbSize}
        onAdd={() => setCameraOpened(true)}
      />
      <CostumeCamera opened={cameraOpened} onClose={() => setCameraOpened(false)} queue={queue} />
    </Stack>
  );
}
