import { useState } from "react";
import { Box, Button, Stack, Text } from "@mantine/core";
import { IconCamera, IconPhoto } from "@tabler/icons-react";
import { useCostumePhotos } from "../hooks/useCostumePhotos";
import { usePhotoUploadQueue } from "../hooks/usePhotoUploadQueue";
import { CostumePhotoViewer } from "./CostumePhotoViewer";
import { CostumePhotoPicker } from "./CostumePhotoPicker";

interface CostumePhotosModalButtonProps {
  costumeId: number;
  costumeName: string;
  inventoryCode?: string;
  photoCount: number;
  label?: string;
  allowUpload?: boolean;
  onOpenChange?: (opened: boolean) => void;
}
/** Одна кнопка и один просмотрщик для выдачи и бирок. Метаданные — по открытию. */
export function CostumePhotosModalButton({ costumeId, costumeName, inventoryCode, photoCount, label, allowUpload = true, onOpenChange }: CostumePhotosModalButtonProps) {
  const [opened, setOpened] = useState(false);
  const photos = useCostumePhotos(costumeId, opened);
  const queue = usePhotoUploadQueue(costumeId);
  const count = photos.data?.length ?? photoCount;
  const changeOpened = (value: boolean) => { setOpened(value); onOpenChange?.(value); };
  return (
    <Box display="inline-flex" style={{ flexShrink: 0 }} onClick={(event) => event.stopPropagation()}>
      <Button variant={count > 0 || queue.failed > 0 ? "light" : "subtle"} color={queue.failed > 0 ? "red" : count > 0 ? "blue" : "gray"} h={44} px="xs" miw={44}
        aria-label={`${count > 0 || !allowUpload ? "Фото" : "Добавить фото"}: ${costumeName}`}
        onClick={(event) => { event.stopPropagation(); changeOpened(true); }}>
        {count > 0 || !allowUpload ? <IconPhoto size={18} /> : <IconCamera size={18} />}
        <Text component="span" size="xs" ml={4}>{label ?? count}{queue.failed > 0 ? " !" : ""}</Text>
      </Button>
      <CostumePhotoViewer opened={opened} onClose={() => changeOpened(false)} title={`${costumeName}${inventoryCode ? ` · ${inventoryCode}` : ""}`}
        photos={photos.data ?? []} loading={photos.isPending} error={photos.isError} onRetry={() => void photos.refetch()}
        actions={allowUpload ? <Stack gap={4}><Text size="sm">Добавить фото</Text><CostumePhotoPicker queue={queue} size="md" /></Stack> : undefined} />
    </Box>
  );
}
