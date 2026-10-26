import { useState } from "react";
import { Menu, Text } from "@mantine/core";
import { IconPhoto } from "@tabler/icons-react";
import { SelectedCard } from "src/components/selection/SelectedCard";
import type { SelectedCostumeCardProps } from "../types/costumeTypes";
import { useDeleteCostume, useUpdateCostume } from "../hooks/useCostumes";
import { useCostumePhotos } from "../photos/hooks/useCostumePhotos";
import { formatCostumeTraits, formatParts } from "../utils/costumeTraits";
import { CostumeCover } from "./CostumeCover";
import { CostumeEditModal } from "./CostumeEditModal";
import { CostumeUpdateForm } from "./costumeUpdateForm";

export function SelectedCostumeCard({
  costume,
  onClearSelection,
  onUpdate,
}: SelectedCostumeCardProps) {
  const updateCostumeMutation = useUpdateCostume();
  const deleteCostumeMutation = useDeleteCostume();
  const [editOpened, setEditOpened] = useState(false);
  // Фото могли только что снять в форме создания, поэтому не опираемся на устаревший photoCount
  const photos = useCostumePhotos(costume.costumeId);
  const cover = photos.data?.[0]?.thumbUrl ?? costume.coverThumbUrl;

  const traits = formatCostumeTraits(costume);
  const parts = formatParts(costume.parts);

  const handleDelete = () => {
    deleteCostumeMutation.mutate(costume.costumeId, {
      onSuccess: () => {
        onClearSelection();
      },
    });
  };

  return (
    <>
      <SelectedCard
        title={costume.name}
        description={
          traits || parts ? (
            <>
              {traits}
              {parts && (
                <Text span size="xs" display="block">
                  Состав: {parts}
                </Text>
              )}
            </>
          ) : undefined
        }
        changeLabel="Выбрать другой костюм"
        deleteModalTitle="Удаление костюма"
        onClear={onClearSelection}
        onDelete={handleDelete}
        isDeleting={deleteCostumeMutation.isPending}
        leading={<CostumeCover url={cover} />}
        extraMenuItems={
          <Menu.Item leftSection={<IconPhoto size={16} />} onClick={() => setEditOpened(true)}>
            Фото и состав
          </Menu.Item>
        }
        renderUpdateForm={(close) => (
          <CostumeUpdateForm
            costume={costume}
            onClose={close}
            isLoading={updateCostumeMutation.isPending}
            onSave={(newName) =>
              updateCostumeMutation.mutate(
                { costumeId: costume.costumeId, data: { name: newName } },
                {
                  onSuccess: (updatedData) => {
                    onUpdate(updatedData);
                    close();
                  },
                },
              )
            }
          />
        )}
      />
      <CostumeEditModal
        costume={costume}
        opened={editOpened}
        onClose={() => setEditOpened(false)}
        onSaved={onUpdate}
      />
    </>
  );
}
