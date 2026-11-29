import { useEffect, useId, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { ActionIcon, Alert, Box, Button, Center, Group, Image, Loader, Modal, Stack, Text } from "@mantine/core";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type { CostumePhotoDto } from "@costumes/shared";

interface CostumePhotoViewerProps {
  photos: CostumePhotoDto[];
  opened: boolean;
  initialIndex?: number;
  title?: string;
  onClose: () => void;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  actions?: ReactNode;
}

/** Компактное модальное окно на телефоне и десктопе, без вложенной галереи. */
export function CostumePhotoViewer({ photos, opened, initialIndex = 0, title = "Фото костюма", onClose, loading, error, onRetry, actions }: CostumePhotoViewerProps) {
  const stackId = useId();
  return (
    <Modal opened={opened} stackId={stackId} onClose={onClose} size="lg" title={title} xOffset={12} yOffset="4dvh"
      closeButtonProps={{ size: 44, "aria-label": "Закрыть фото" }}
      styles={{ content: { maxHeight: "92dvh" }, body: { paddingBottom: "max(16px, env(safe-area-inset-bottom))" } }}>
      {opened && (
        <Stack gap="sm">
          {loading ? <Center mih={96}><Loader aria-label="Загрузка фото" /></Center> : error ? (
            <Alert color="red" title="Не удалось загрузить фото"><Button mt="xs" variant="light" onClick={onRetry}>Повторить</Button></Alert>
          ) : photos.length > 0 ? (
            <ViewerBody key={initialIndex} photos={photos} initialIndex={Math.max(0, Math.min(initialIndex, photos.length - 1))} />
          ) : <Center mih={96}><Text c="dimmed">Фото пока нет</Text></Center>}
          {actions}
        </Stack>
      )}
    </Modal>
  );
}

function ViewerBody({ photos, initialIndex }: { photos: CostumePhotoDto[]; initialIndex: number }) {
  const viewerRef = useRef<HTMLDivElement>(null);
  useEffect(() => { viewerRef.current?.focus(); }, []);
  const [index, setIndex] = useState(initialIndex);
  const [touchStart, setTouchStart] = useState<{ x: number; y: number } | null>(null);
  const currentIndex = Math.min(index, photos.length - 1);
  const current = photos[currentIndex];
  const go = (step: number) => setIndex((value) => (Math.min(value, photos.length - 1) + step + photos.length) % photos.length);
  const onTouchEnd = (event: TouchEvent) => {
    if (!touchStart || !event.changedTouches[0]) return;
    const deltaX = event.changedTouches[0].clientX - touchStart.x;
    const deltaY = event.changedTouches[0].clientY - touchStart.y;
    setTouchStart(null);
    if (Math.abs(deltaX) >= 50 && Math.abs(deltaX) > Math.abs(deltaY)) go(deltaX < 0 ? 1 : -1);
  };
  return (
    <Box ref={viewerRef} data-autofocus tabIndex={0} aria-label="Просмотр фотографий" onKeyDown={(event) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        go(event.key === "ArrowLeft" ? -1 : 1);
      }
    }} onTouchStart={(event) => setTouchStart({ x: event.touches[0].clientX, y: event.touches[0].clientY })}
      onTouchEnd={onTouchEnd} onTouchCancel={() => setTouchStart(null)}>
      <ViewerImage key={current.url} url={current.url} />
      <Group justify="space-between" mt="sm">
        <ActionIcon variant="default" size={44} aria-label="Предыдущее фото" onClick={() => go(-1)} disabled={photos.length < 2}><IconChevronLeft /></ActionIcon>
        <Text aria-label="Номер фото">{currentIndex + 1} / {photos.length}</Text>
        <ActionIcon variant="default" size={44} aria-label="Следующее фото" onClick={() => go(1)} disabled={photos.length < 2}><IconChevronRight /></ActionIcon>
      </Group>
    </Box>
  );
}

function ViewerImage({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  return (
    <Center pos="relative" mih={120}>
      {failed ? <Stack align="center"><Text c="red">Не удалось открыть изображение</Text><Button variant="light" onClick={() => { setFailed(false); setLoaded(false); setAttempt((value) => value + 1); }}>Повторить загрузку изображения</Button></Stack> : (
        <>
          {!loaded && <Loader pos="absolute" aria-label="Загрузка изображения" />}
          <Image key={attempt} src={url} alt="Фото костюма" fit="contain" w="auto" maw="100%" h="auto" mah="58dvh" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
        </>
      )}
    </Center>
  );
}
