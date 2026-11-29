import { useState } from "react";
import { Button, FileButton, Group } from "@mantine/core";
import { IconCamera, IconPhoto } from "@tabler/icons-react";
import { CostumeCamera, type PhotoUploadQueueState } from "./CostumeCamera";
import { PhotoUploadStatus } from "./PhotoUploadStatus";

interface CostumePhotoPickerProps {
  queue: PhotoUploadQueueState;
  size?: "xs" | "sm" | "md";
}

/** Кнопки «Снять» (камера с серийной съёмкой) и «Из галереи» (несколько файлов). */
export function CostumePhotoPicker({ queue, size = "sm" }: CostumePhotoPickerProps) {
  const [cameraOpened, setCameraOpened] = useState(false);
  return (
    <>
      <Group gap="xs">
        <Button size={size} variant="light" leftSection={<IconCamera size={16} />} onClick={() => setCameraOpened(true)}>
          Снять
        </Button>
        <FileButton onChange={(files) => queue.add(files)} accept="image/*" multiple>
          {(props) => (
            <Button {...props} size={size} variant="default" leftSection={<IconPhoto size={16} />}>
              Из галереи
            </Button>
          )}
        </FileButton>
        {queue.total > 0 && (
          <Button size={size} variant="subtle" onClick={() => setCameraOpened(true)}>
            ↑ {queue.done}/{queue.total}
          </Button>
        )}
      </Group>
      <PhotoUploadStatus queue={queue} />
      <CostumeCamera opened={cameraOpened} onClose={() => setCameraOpened(false)} queue={queue} />
    </>
  );
}
