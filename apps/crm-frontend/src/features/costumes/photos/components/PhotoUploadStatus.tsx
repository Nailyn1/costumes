import { Alert, Button, Group, Progress, Stack, Text } from "@mantine/core";
import type { PhotoUploadQueueState } from "./CostumeCamera";

/** Результат виден и после закрытия камеры: снятое ещё не означает сохранённое. */
export function PhotoUploadStatus({ queue }: { queue: PhotoUploadQueueState }) {
  if (queue.total === 0) return null;
  const preparing = queue.items.filter((item) => item.status === "compressing").length;
  const waiting = queue.items.filter((item) => item.status === "waiting").length;
  return (
    <Stack gap={4} role="status" aria-label="Загрузка фотографий">
      {queue.pending > 0 && <><Text size="sm">{preparing > 0 ? `Подготовка фото: ${preparing}` : waiting > 0 ? `Ожидает загрузки: ${waiting}` : `Загружается: ${queue.pending}`}</Text><Progress value={(queue.done / queue.total) * 100} /></>}
      {queue.done > 0 && <Text size="sm" c="green.8">Сохранено: {queue.done}</Text>}
      {queue.failed > 0 && <Alert color="red" title={`Не сохранено: ${queue.failed}`}>
        <Stack gap="xs">
          {queue.items.filter((item) => item.status === "error").map((item) => <Group key={item.id} gap="xs" wrap="nowrap"><Text size="sm" flex={1}>{item.error ?? "Фото не сохранено"}</Text><Button size="compact-xs" variant="subtle" color="red" onClick={() => queue.remove(item.id)}>Убрать</Button></Group>)}
          {queue.retryableFailed > 0 && <Button variant="light" color="red" onClick={queue.retryFailed}>Повторить загрузку ({queue.retryableFailed})</Button>}
        </Stack>
      </Alert>}
    </Stack>
  );
}
