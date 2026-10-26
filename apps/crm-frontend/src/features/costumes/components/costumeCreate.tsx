import { useState } from "react";
import { Button, Collapse, Stack, TextInput } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import { useCreateCostume } from "../hooks/useCostumes";
import { usePhotoUploadQueue } from "../photos/hooks/usePhotoUploadQueue";
import { CostumePhotoPicker } from "../photos/components/CostumePhotoPicker";
import type { CostumeCreateFormProps } from "../types/costumeTypes";
import { costumeFormSchema, emptyCostumeFormValues, formValuesToRequest } from "../utils/costumeForm";
import { CostumeCatalogFields } from "./CostumeCatalogFields";

export function CostumeCreateForm({ onCreated, buttonText = "Создать и выбрать" }: CostumeCreateFormProps) {
  const createMutation = useCreateCostume();
  const isMobile = useMediaQuery("(max-width: 48em)");
  const [moreOpened, setMoreOpened] = useState(false);
  // На мобильном дополнительные поля свёрнуты; фото видно всегда: снимать удобно в момент брони
  const showMore = !isMobile || moreOpened;
  const photos = usePhotoUploadQueue(null);

  const form = useForm({
    initialValues: emptyCostumeFormValues(),
    validate: schemaResolver(costumeFormSchema),
  });

  const handleSubmit = (values: typeof form.values) => {
    createMutation.mutate(formValuesToRequest(values), {
      onSuccess: (data) => {
        // Снятые до создания кадры уходят сразу, даже если форма сейчас закроется
        photos.start(data.costumeId);
        onCreated(data);
        form.reset();
      },
    });
  };

  return (
    <form onSubmit={form.onSubmit(handleSubmit)}>
      <Stack gap="xs">
        <TextInput
          label="Название нового костюма"
          placeholder="Введите название"
          {...form.getInputProps("name")}
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              form.onSubmit(handleSubmit)();
            }
          }}
        />
        {isMobile && (
          <Button
            variant="subtle"
            size="xs"
            onClick={() => setMoreOpened((value) => !value)}
            rightSection={moreOpened ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
          >
            Категория, размер, состав
          </Button>
        )}
        <Collapse expanded={showMore}>
          <CostumeCatalogFields form={form} />
        </Collapse>
        <CostumePhotoPicker queue={photos} size="xs" />
        <Button type="submit" size="xs" loading={createMutation.isPending} fullWidth>
          {buttonText}
        </Button>
      </Stack>
    </form>
  );
}
