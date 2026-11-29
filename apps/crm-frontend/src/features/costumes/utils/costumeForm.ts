import { z } from "zod";
import {
  CostumeGenderSchema,
  DEFAULT_COSTUME_PARTS,
  MAX_COSTUME_PARTS,
  findDuplicateCostumePart,
  normalizeCostumeParts,
  type CostumeGenderDto,
  type CostumePartDto,
  type CreateCostumesRequestDto,
  type UpdateCostumesRequestDto,
} from "@costumes/shared";
import type { SelectedCostumeData } from "../types/costumeTypes";

const height = z.union(
  [
    z
      .number()
      .int("Рост — целое число")
      .min(50, "Рост от 50 до 200 см")
      .max(200, "Рост от 50 до 200 см"),
    z.literal(""),
  ],
  { error: "Рост от 50 до 200 см" },
);

export const costumeFormSchema = z
  .object({
    name: z.string().trim().min(2, "Слишком короткое название костюма").max(100, "Слишком длинное название"),
    categoryId: z.string().nullable(),
    gender: CostumeGenderSchema.nullable(),
    heightFrom: height,
    heightTo: height,
    sizeLabel: z.string().trim().max(20, "Не длиннее 20 символов"),
    parts: z
      .array(
        z.object({
          name: z.string().trim().min(1, "Название части не может быть пустым").max(40, "Не длиннее 40 символов"),
          qty: z.number().int().min(1, "Количество от 1 до 20").max(20, "Количество от 1 до 20"),
        }),
      )
      .max(MAX_COSTUME_PARTS, `Не больше ${MAX_COSTUME_PARTS} частей`),
  })
  .superRefine((value, ctx) => {
    if (
      value.heightFrom !== "" &&
      value.heightTo !== "" &&
      value.heightFrom > value.heightTo
    ) {
      ctx.addIssue({ code: "custom", path: ["heightTo"], message: "«До» не может быть меньше «от»" });
    }
    const duplicate = findDuplicateCostumePart(value.parts);
    if (duplicate) {
      ctx.addIssue({ code: "custom", path: ["parts"], message: `Часть «${duplicate}» указана дважды` });
    }
  });

export interface CostumeFormValues {
  name: string;
  /** id категории строкой — так её отдаёт `Select`. */
  categoryId: string | null;
  gender: CostumeGenderDto | null;
  heightFrom: number | "";
  heightTo: number | "";
  sizeLabel: string;
  parts: CostumePartDto[];
}

/** Новый костюм: состав по умолчанию из shared, остальное пусто. */
export function emptyCostumeFormValues(name = ""): CostumeFormValues {
  return {
    name,
    categoryId: null,
    gender: null,
    heightFrom: "",
    heightTo: "",
    sizeLabel: "",
    parts: DEFAULT_COSTUME_PARTS.map((part) => ({ ...part })),
  };
}

export function costumeToFormValues(costume: SelectedCostumeData): CostumeFormValues {
  return {
    name: costume.name,
    categoryId: costume.category ? String(costume.category.id) : null,
    gender: costume.gender ?? null,
    heightFrom: costume.heightFrom ?? "",
    heightTo: costume.heightTo ?? "",
    sizeLabel: costume.sizeLabel ?? "",
    parts: (costume.parts ?? []).map((part) => ({ ...part })),
  };
}

const orNull = (value: number | "") => (value === "" ? null : value);

/** Тело запроса. Пустое поле уходит `null`: при изменении так сбрасывается значение. */
export function formValuesToRequest(values: CostumeFormValues): CreateCostumesRequestDto & UpdateCostumesRequestDto {
  return {
    name: values.name.trim(),
    categoryId: values.categoryId === null ? null : Number(values.categoryId),
    gender: values.gender,
    heightFrom: orNull(values.heightFrom),
    heightTo: orNull(values.heightTo),
    sizeLabel: values.sizeLabel.trim() || null,
    parts: normalizeCostumeParts(values.parts),
  };
}
