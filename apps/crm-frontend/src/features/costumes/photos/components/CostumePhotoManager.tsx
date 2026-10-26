import { ActionIcon, Badge, Box, Group, Image, Loader, Stack, Text } from "@mantine/core";
import { IconChevronLeft, IconChevronRight, IconTrash } from "@tabler/icons-react";
import { useCostumePhotos, useDeleteCostumePhoto, useReorderCostumePhotos } from "../hooks/useCostumePhotos";
import { usePhotoUploadQueue } from "../hooks/usePhotoUploadQueue";
import { CostumePhotoPicker } from "./CostumePhotoPicker";

/** Управление фото существующего костюма: добавить серией, удалить, порядок (первое — обложка). */
export function CostumePhotoManager({ costumeId }: { costumeId: number }) {
  const photos = useCostumePhotos(costumeId);
  const queue = usePhotoUploadQueue(costumeId);
  const remove = useDeleteCostumePhoto(costumeId);
  const reorder = useReorderCostumePhotos(costumeId);
  const busy = remove.isPending || reorder.isPending;

  const move = (index: number, step: -1 | 1) => {
    const ids = (photos.data ?? []).map((photo) => photo.id);
    const target = index + step;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    reorder.mutate(ids);
  };

  return (
    <Stack gap="xs">
      <Text size="sm" fw={500}>
        Фото
      </Text>
      {photos.isPending ? (
        <Loader size="xs" aria-label="Загрузка фото" />
      ) : photos.data && photos.data.length > 0 ? (
        <Group gap="xs">
          {photos.data.map((photo, index) => (
            <Stack key={photo.id} gap={2} align="center">
              <Box pos="relative">
                <Image src={photo.thumbUrl} alt={`Фото ${index + 1}`} loading="lazy" w={84} h={84} radius="sm" fit="cover" />
                {index === 0 && (
                  <Badge size="xs" pos="absolute" bottom={4} left={4}>
                    Обложка
                  </Badge>
                )}
              </Box>
              <Group gap={2} wrap="nowrap">
                <ActionIcon
                  size="sm"
                  variant="subtle"
                  aria-label={`Фото ${index + 1}: левее`}
                  disabled={busy || index === 0}
                  onClick={() => move(index, -1)}
                >
                  <IconChevronLeft size={14} />
                </ActionIcon>
                <ActionIcon
                  size="sm"
                  variant="subtle"
                  color="red"
                  aria-label={`Фото ${index + 1}: удалить`}
                  disabled={busy}
                  onClick={() => remove.mutate(photo.id)}
                >
                  <IconTrash size={14} />
                </ActionIcon>
                <ActionIcon
                  size="sm"
                  variant="subtle"
                  aria-label={`Фото ${index + 1}: правее`}
                  disabled={busy || index === (photos.data?.length ?? 0) - 1}
                  onClick={() => move(index, 1)}
                >
                  <IconChevronRight size={14} />
                </ActionIcon>
              </Group>
            </Stack>
          ))}
        </Group>
      ) : (
        <Text size="xs" c="dimmed">
          Фото пока нет
        </Text>
      )}
      <CostumePhotoPicker queue={queue} />
    </Stack>
  );
}
