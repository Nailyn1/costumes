import { useState } from "react";
import { Button, Group, Image, Loader, ScrollArea, Text, UnstyledButton } from "@mantine/core";
import { IconCamera } from "@tabler/icons-react";
import { useCostumePhotos } from "../hooks/useCostumePhotos";
import { CostumePhotoViewer } from "./CostumePhotoViewer";

interface CostumePhotoStripProps {
  costumeId: number;
  /** Из списка/заказа: 0 — список фото не запрашиваем вовсе. */
  photoCount: number;
  /** Нет фото → показываем кнопку «Добавить фото» (камера из T-112). */
  onAdd?: () => void;
  thumbSize?: number;
}

/** Горизонтальная лента превью; список фото запрашивается только если они есть. */
export function CostumePhotoStrip({ costumeId, photoCount, onAdd, thumbSize = 72 }: CostumePhotoStripProps) {
  const photos = useCostumePhotos(costumeId, photoCount > 0);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  if (photoCount === 0) {
    return onAdd ? (
      <Button variant="light" size="xs" leftSection={<IconCamera size={16} />} onClick={onAdd}>
        Добавить фото
      </Button>
    ) : (
      <Text size="sm" c="dimmed">
        Фото нет
      </Text>
    );
  }

  if (photos.isPending) return <Loader size="xs" aria-label="Загрузка фото" />;
  if (photos.isError) return <Text size="sm" c="red">Не удалось загрузить фото</Text>;

  return (
    <>
      <ScrollArea type="auto" scrollbarSize={6}>
        <Group gap="xs" wrap="nowrap" pb={6}>
          {photos.data.map((photo, index) => (
            <UnstyledButton
              key={photo.id}
              aria-label={`Фото ${index + 1}`}
              style={{ flex: "0 0 auto" }}
              onClick={() => setViewerIndex(index)}
            >
              <Image
                src={photo.thumbUrl}
                alt=""
                loading="lazy"
                w={thumbSize}
                h={thumbSize}
                radius="sm"
                fit="cover"
              />
            </UnstyledButton>
          ))}
        </Group>
      </ScrollArea>
      <CostumePhotoViewer
        photos={photos.data}
        opened={viewerIndex !== null}
        initialIndex={viewerIndex ?? 0}
        onClose={() => setViewerIndex(null)}
      />
    </>
  );
}
