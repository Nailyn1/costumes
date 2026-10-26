import { useState, type TouchEvent } from "react";
import { ActionIcon, Group, Image, Modal, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type { CostumePhotoDto } from "@costumes/shared";

interface CostumePhotoViewerProps {
  photos: CostumePhotoDto[];
  opened: boolean;
  initialIndex?: number;
  title?: string;
  onClose: () => void;
}

const SWIPE_THRESHOLD_PX = 50;

/** Полный размер грузится только пока модалка открыта: закрытая не держит картинки в DOM. */
export function CostumePhotoViewer({
  photos,
  opened,
  initialIndex = 0,
  title = "Фото костюма",
  onClose,
}: CostumePhotoViewerProps) {
  const isMobile = useMediaQuery("(max-width: 48em)");
  return (
    <Modal opened={opened} onClose={onClose} fullScreen={isMobile} size="xl" title={title}>
      {photos.length > 0 && (
        <ViewerBody
          // новый индекс при каждом открытии
          key={initialIndex}
          photos={photos}
          initialIndex={Math.min(initialIndex, photos.length - 1)}
        />
      )}
    </Modal>
  );
}

function ViewerBody({ photos, initialIndex }: { photos: CostumePhotoDto[]; initialIndex: number }) {
  const [index, setIndex] = useState(initialIndex);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const current = photos[Math.min(index, photos.length - 1)];

  const go = (step: number) => setIndex((value) => (value + step + photos.length) % photos.length);

  const onTouchEnd = (event: TouchEvent) => {
    if (touchStartX === null) return;
    const delta = event.changedTouches[0].clientX - touchStartX;
    setTouchStartX(null);
    if (Math.abs(delta) >= SWIPE_THRESHOLD_PX) go(delta < 0 ? 1 : -1);
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") go(-1);
        if (event.key === "ArrowRight") go(1);
      }}
      onTouchStart={(event) => setTouchStartX(event.touches[0].clientX)}
      onTouchEnd={onTouchEnd}
    >
      <Image src={current.url} alt="Фото костюма" fit="contain" mah="75vh" />
      <Group justify="space-between" mt="sm">
        <ActionIcon variant="default" size="lg" aria-label="Предыдущее фото" onClick={() => go(-1)} disabled={photos.length < 2}>
          <IconChevronLeft />
        </ActionIcon>
        <Text aria-label="Номер фото">
          {Math.min(index, photos.length - 1) + 1}/{photos.length}
        </Text>
        <ActionIcon variant="default" size="lg" aria-label="Следующее фото" onClick={() => go(1)} disabled={photos.length < 2}>
          <IconChevronRight />
        </ActionIcon>
      </Group>
    </div>
  );
}
