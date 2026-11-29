import { ActionIcon, Box, Group, Text, UnstyledButton } from "@mantine/core";
import { IconChevronRight, IconEdit } from "@tabler/icons-react";
import type { SelectedCostumeData } from "../types/costumeTypes";
import { formatCostumeTraits } from "../utils/costumeTraits";
import { CostumeCover } from "./CostumeCover";

interface CostumeResultCardProps {
  costume: SelectedCostumeData;
  onClick: () => void;
  /** Открыть полную карточку: фото, категория, размер, состав. */
  onEdit?: () => void;
}

export function CostumeResultCard({ costume, onClick, onEdit }: CostumeResultCardProps) {
  const traits = formatCostumeTraits(costume);
  return (
    <Group wrap="nowrap" gap="xs" align="stretch">
      <UnstyledButton
        onClick={onClick}
        p="sm"
        style={{ border: "1px solid #eee", borderRadius: "8px", flex: 1, minWidth: 0 }}
      >
        <Group justify="space-between" wrap="nowrap" align="center">
          <Group gap="sm" wrap="nowrap" align="center" style={{ flex: 1, minWidth: 0 }}>
            <CostumeCover url={costume.coverThumbUrl} size={56} />
            <Box style={{ flex: 1, minWidth: 0 }}>
              <Text fw={600} size="lg" truncate>
                {costume.name}
              </Text>
              <Text size="sm" c="dimmed">
                Код: {costume.inventoryCode}
              </Text>
              {traits && (
                <Text size="sm" c="dimmed" truncate>
                  {traits}
                </Text>
              )}
            </Box>
          </Group>
          <IconChevronRight size={18} color="var(--mantine-color-gray-5)" style={{ flexShrink: 0 }} />
        </Group>
      </UnstyledButton>
      {onEdit && (
        <ActionIcon variant="default" size="xl" aria-label={`Изменить: ${costume.name}`} onClick={onEdit} h="auto">
          <IconEdit size={18} />
        </ActionIcon>
      )}
    </Group>
  );
}
