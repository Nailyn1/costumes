import { useState } from "react";
import { ActionIcon, Button, Modal } from "@mantine/core";
import { IconCamera } from "@tabler/icons-react";
import { CostumePhotosBlock } from "./CostumePhotosBlock";

interface CostumePhotosModalButtonProps {
  costumeId: number;
  costumeName: string;
  photoCount: number;
  /** Кнопка с текстом вместо значка (для десктопной таблицы). */
  label?: string;
}

/** Фото по запросу: список и картинки грузятся только после нажатия. */
export function CostumePhotosModalButton({ costumeId, costumeName, photoCount, label }: CostumePhotosModalButtonProps) {
  const [opened, setOpened] = useState(false);
  const ariaLabel = `Фото: ${costumeName}`;
  return (
    <>
      {label ? (
        <Button size="xs" variant="light" leftSection={<IconCamera size={16} />} aria-label={ariaLabel} onClick={() => setOpened(true)}>
          {label}
        </Button>
      ) : (
        <ActionIcon variant="light" size="lg" aria-label={ariaLabel} onClick={() => setOpened(true)}>
          <IconCamera size={18} />
        </ActionIcon>
      )}
      <Modal opened={opened} onClose={() => setOpened(false)} title={costumeName} centered>
        {opened && <CostumePhotosBlock costumeId={costumeId} photoCount={photoCount} thumbSize={96} />}
      </Modal>
    </>
  );
}
