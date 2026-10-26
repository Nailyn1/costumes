import { Button, Group, Modal, Stack, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import { useUpdateCostume } from "../hooks/useCostumes";
import { CostumePhotoManager } from "../photos/components/CostumePhotoManager";
import type { SelectedCostumeData } from "../types/costumeTypes";
import { costumeFormSchema, costumeToFormValues, formValuesToRequest } from "../utils/costumeForm";
import { CostumeCatalogFields } from "./CostumeCatalogFields";

interface CostumeEditModalProps {
  costume: SelectedCostumeData;
  opened: boolean;
  onClose: () => void;
  onSaved?: (updated: SelectedCostumeData) => void;
}

/** Все поля костюма, фото и состав. Содержимое монтируется при открытии — форма всегда свежая. */
export function CostumeEditModal({ costume, opened, onClose, onSaved }: CostumeEditModalProps) {
  const isMobile = useMediaQuery("(max-width: 48em)");
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      fullScreen={isMobile}
      size="lg"
      title={`Костюм${costume.inventoryCode ? ` ${costume.inventoryCode}` : ""}`}
    >
      <CostumeEditBody costume={costume} onClose={onClose} onSaved={onSaved} />
    </Modal>
  );
}

function CostumeEditBody({
  costume,
  onClose,
  onSaved,
}: Pick<CostumeEditModalProps, "costume" | "onClose" | "onSaved">) {
  const updateMutation = useUpdateCostume();
  const form = useForm({
    initialValues: costumeToFormValues(costume),
    validate: schemaResolver(costumeFormSchema),
  });

  const handleSubmit = (values: typeof form.values) => {
    updateMutation.mutate(
      { costumeId: costume.costumeId, data: formValuesToRequest(values) },
      {
        onSuccess: (updated) => {
          onSaved?.(updated);
          onClose();
        },
      },
    );
  };

  return (
    <Stack gap="md">
      <form onSubmit={form.onSubmit(handleSubmit)}>
        <Stack gap="xs">
          <TextInput label="Название" {...form.getInputProps("name")} />
          <CostumeCatalogFields form={form} />
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={onClose} disabled={updateMutation.isPending}>
              Отмена
            </Button>
            <Button type="submit" loading={updateMutation.isPending}>
              Сохранить
            </Button>
          </Group>
        </Stack>
      </form>
      <CostumePhotoManager costumeId={costume.costumeId} />
    </Stack>
  );
}
