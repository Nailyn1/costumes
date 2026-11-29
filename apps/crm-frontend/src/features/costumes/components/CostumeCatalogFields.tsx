import { Button, Group, NumberInput, Select, Stack, Text, TextInput } from "@mantine/core";
import type { UseFormReturnType } from "@mantine/form";
import type { CostumeGenderDto } from "@costumes/shared";
import { categorySelectData, useCostumeCategories } from "../hooks/useCostumeCategories";
import type { CostumeFormValues } from "../utils/costumeForm";
import { GENDER_LABELS, GENDER_SHORT } from "../utils/costumeTraits";
import { CostumePartsEditor } from "./CostumePartsEditor";

const GENDERS: CostumeGenderDto[] = ["girl", "boy", "unisex"];

interface GenderToggleProps {
  value: CostumeGenderDto | null;
  onChange: (value: CostumeGenderDto | null) => void;
  size?: "xs" | "sm";
}

/** Д / М / Уни; повторное нажатие снимает выбор. */
export function GenderToggle({ value, onChange, size = "sm" }: GenderToggleProps) {
  return (
    <Button.Group>
      {GENDERS.map((gender) => (
        <Button
          key={gender}
          size={size}
          variant={value === gender ? "filled" : "default"}
          aria-pressed={value === gender}
          aria-label={GENDER_LABELS[gender]}
          onClick={() => onChange(value === gender ? null : gender)}
        >
          {GENDER_SHORT[gender]}
        </Button>
      ))}
    </Button.Group>
  );
}

interface CostumeCatalogFieldsProps {
  form: UseFormReturnType<CostumeFormValues>;
  /** Состав — отдельным блоком, чтобы форма могла вынести его под раскрытие. */
  withParts?: boolean;
}

/** Необязательные поля каталога: категория, пол, рост, размер и состав. */
export function CostumeCatalogFields({ form, withParts = true }: CostumeCatalogFieldsProps) {
  const categories = useCostumeCategories();

  return (
    <Stack gap="xs">
      <Select
        label="Категория"
        placeholder="Не выбрана"
        data={categorySelectData(categories.data)}
        searchable
        clearable
        nothingFoundMessage="Категорий нет"
        {...form.getInputProps("categoryId")}
      />
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Пол
        </Text>
        <GenderToggle value={form.values.gender} onChange={(gender) => form.setFieldValue("gender", gender)} />
      </Stack>
      <Group gap="xs" grow align="flex-start">
        <NumberInput
          label="Рост от, см"
          min={50}
          max={200}
          allowDecimal={false}
          hideControls
          inputMode="numeric"
          {...form.getInputProps("heightFrom")}
        />
        <NumberInput
          label="до, см"
          min={50}
          max={200}
          allowDecimal={false}
          hideControls
          inputMode="numeric"
          {...form.getInputProps("heightTo")}
        />
        <TextInput label="Размер с бирки" placeholder="Р32" maxLength={20} {...form.getInputProps("sizeLabel")} />
      </Group>
      {withParts && (
        <CostumePartsEditor
          value={form.values.parts}
          onChange={(parts) => form.setFieldValue("parts", parts)}
          error={form.errors.parts}
        />
      )}
    </Stack>
  );
}
