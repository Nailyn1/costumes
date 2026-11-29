import type { CostumeGenderDto, CostumePartDto } from "@costumes/shared";
import type { SelectedCostumeData } from "../types/costumeTypes";

export const GENDER_LABELS: Record<CostumeGenderDto, string> = {
  girl: "Девочка",
  boy: "Мальчик",
  unisex: "Универсальный",
};

export const GENDER_SHORT: Record<CostumeGenderDto, string> = {
  girl: "Д",
  boy: "М",
  unisex: "Уни",
};

/** «104–116 см»; одна граница — точный рост («104 см»); ничего — пусто. */
export function formatHeightRange(from?: number | null, to?: number | null): string {
  if (from != null && to != null) return from === to ? `${from} см` : `${from}–${to} см`;
  const only = from ?? to;
  return only != null ? `${only} см` : "";
}

/** «Кавказские · Д · 104–116 см · Р32» — только то, что заполнено. */
export function formatCostumeTraits(
  costume: Pick<SelectedCostumeData, "category" | "gender" | "heightFrom" | "heightTo" | "sizeLabel">,
): string {
  return [
    costume.category?.name,
    costume.gender ? GENDER_SHORT[costume.gender] : "",
    formatHeightRange(costume.heightFrom, costume.heightTo),
    costume.sizeLabel,
  ]
    .filter((part): part is string => !!part)
    .join(" · ");
}

/** «Головной убор · Фартук ×2». */
export function formatParts(parts: readonly CostumePartDto[] | undefined): string {
  return (parts ?? []).map((part) => (part.qty > 1 ? `${part.name} ×${part.qty}` : part.name)).join(" · ");
}
