import { useEffect, useId, useRef, useState } from "react";
import { ActionIcon, Alert, Box, Button, FileButton, Group, Image, Loader, Modal, Stack, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconCamera, IconCheck, IconPhoto, IconRefresh, IconX } from "@tabler/icons-react";
import type { usePhotoUploadQueue } from "../hooks/usePhotoUploadQueue";

export type PhotoUploadQueueState = ReturnType<typeof usePhotoUploadQueue>;

interface CostumeCameraProps {
  opened: boolean;
  onClose: () => void;
  queue: PhotoUploadQueueState;
}

function cameraErrorMessage(error: unknown) {
  if (!navigator.mediaDevices?.getUserMedia) {
    return "Камера недоступна: для съёмки нужно открыть CRM по HTTPS. Выберите фото из галереи.";
  }
  const name = (error as { name?: string } | null)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Нет доступа к камере. Разрешите её в настройках браузера или выберите фото из галереи.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "Камера не найдена. Выберите фото из галереи.";
  }
  return "Не удалось запустить камеру. Выберите фото из галереи.";
}

/**
 * Камера открывается один раз; каждое нажатие затвора снимает кадр и сразу отправляет
 * его в очередь загрузки. Поток останавливается при закрытии и размонтировании.
 */
export function CostumeCamera({ opened, onClose, queue }: CostumeCameraProps) {
  const isMobile = useMediaQuery("(max-width: 48em)");
  const stackId = useId();
  return (
    <Modal
      stackId={stackId}
      opened={opened}
      onClose={onClose}
      fullScreen={isMobile}
      size="lg"
      title="Фото костюма"
      closeOnClickOutside={false}
    >
      <Stack gap="sm">
        <Viewfinder queue={queue} />
        <CapturedStrip queue={queue} />
        <Group justify="space-between">
          <Text size="sm" c="dimmed">
            {queue.total > 0 ? `↑ ${queue.done}/${queue.total}` : "Снимайте — фото уходят сразу"}
          </Text>
          <Button onClick={onClose} leftSection={<IconCheck size={18} />}>
            Готово
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** Монтируется только пока модалка открыта: закрытие гасит поток и сбрасывает состояние. */
function Viewfinder({ queue }: { queue: PhotoUploadQueueState }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    let stream: MediaStream | null = null;

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(cameraErrorMessage(null));
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        setReady(true);
      } catch (cause) {
        if (!cancelled) setError(cameraErrorMessage(cause));
      }
    };
    void start();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, []);

  const shoot = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    // createImageBitmap фиксирует текущий кадр сразу, не дожидаясь сжатия
    queue.add([await createImageBitmap(video)]);
  };

  return (
    <>
      {error && (
        <Alert color="yellow" title="Съёмка недоступна">
          {error}
        </Alert>
      )}
      <Box pos="relative" bg="black" bdrs="md" display={error ? "none" : "block"} style={{ overflow: "hidden" }}>
        <Box
          component="video"
          ref={videoRef}
          playsInline
          muted
          aria-label="Видоискатель камеры"
          w="100%"
          mah="60vh"
          display="block"
        />
        {!ready && (
          <Group justify="center" pos="absolute" top={0} bottom={0} left={0} right={0}>
            <Loader color="white" />
          </Group>
        )}
      </Box>
      <Group justify="space-between" wrap="nowrap">
        <FileButton onChange={(files) => queue.add(files)} accept="image/*" multiple>
          {(props) => (
            <Button {...props} variant="default" leftSection={<IconPhoto size={18} />}>
              Из галереи
            </Button>
          )}
        </FileButton>
        {!error && (
          <Button onClick={shoot} disabled={!ready} size="md" leftSection={<IconCamera size={20} />}>
            Снять
          </Button>
        )}
      </Group>
    </>
  );
}

function CapturedStrip({ queue }: { queue: PhotoUploadQueueState }) {
  if (queue.items.length === 0) return null;
  return (
    <Stack gap={4}>
      <Group gap="xs" wrap="nowrap" pt={4} style={{ overflowX: "auto" }}>
        {queue.items.map((item) => (
          <Box key={item.id} pos="relative" style={{ flex: "0 0 auto" }}>
            {item.previewUrl ? (
              <Image src={item.previewUrl} w={64} h={64} radius="sm" fit="cover" alt="Снятый кадр" />
            ) : (
              <Group justify="center" w={64} h={64} bg="gray.1" bdrs="sm">
                {item.status === "done" ? <IconCheck size={22} color="green" /> : <Loader size="xs" />}
              </Group>
            )}
            {item.status !== "done" && (
              <ActionIcon
                size="xs"
                color="red"
                variant="filled"
                radius="xl"
                aria-label="Убрать кадр"
                pos="absolute" top={-4} right={-4}
                onClick={() => queue.remove(item.id)}
              >
                <IconX size={12} />
              </ActionIcon>
            )}
            {item.status === "error" && (
              <Text size="xs" c="red" ta="center">
                Ошибка
              </Text>
            )}
          </Box>
        ))}
      </Group>
      {queue.failed > 0 && (
        <Button size="xs" variant="light" color="red" leftSection={<IconRefresh size={14} />} onClick={queue.retryFailed}>
          Повторить неудавшиеся ({queue.failed})
        </Button>
      )}
    </Stack>
  );
}
