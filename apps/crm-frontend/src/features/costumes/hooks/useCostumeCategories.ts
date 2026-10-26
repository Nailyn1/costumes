import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CostumeCategoryNodeDto,
  CreateCostumeCategoryRequestDto,
  UpdateCostumeCategoryRequestDto,
} from "@costumes/shared";
import { costumeCategoryService } from "../services/costumeCategories.service";
import { costumesKeys } from "./useCostumes";

export const costumeCategoriesKeys = {
  all: ["costume-categories"] as const,
};

/** Справочник маленький и меняется редко — держим в кэше, меняем через мутации ниже. */
export function useCostumeCategories(enabled = true) {
  return useQuery({
    queryKey: costumeCategoriesKeys.all,
    queryFn: () => costumeCategoryService.list(),
    staleTime: 1000 * 60 * 10,
    enabled,
  });
}

function useRefreshCategories() {
  const queryClient = useQueryClient();
  return (alsoCostumes: boolean) => {
    void queryClient.invalidateQueries({ queryKey: costumeCategoriesKeys.all });
    // имя категории показывается в карточках костюмов
    if (alsoCostumes) void queryClient.invalidateQueries({ queryKey: costumesKeys.all });
  };
}

export function useCreateCostumeCategory() {
  const refresh = useRefreshCategories();
  return useMutation({
    mutationFn: (data: CreateCostumeCategoryRequestDto) => costumeCategoryService.create(data),
    onSuccess: () => refresh(false),
  });
}

export function useUpdateCostumeCategory() {
  const refresh = useRefreshCategories();
  return useMutation({
    mutationFn: ({ categoryId, data }: { categoryId: number; data: UpdateCostumeCategoryRequestDto }) =>
      costumeCategoryService.update(categoryId, data),
    onSuccess: () => refresh(true),
  });
}

export function useDeleteCostumeCategory() {
  const refresh = useRefreshCategories();
  return useMutation({
    mutationFn: (categoryId: number) => costumeCategoryService.remove(categoryId),
    onSuccess: () => refresh(true),
  });
}

/** Плоский список для выбора: основная категория и её подкатегории с группами. */
export function categorySelectData(tree: CostumeCategoryNodeDto[] | undefined) {
  return (tree ?? []).flatMap((main) => [
    { value: String(main.id), label: main.name },
    ...main.children.map((child) => ({
      value: String(child.id),
      label: `${main.name} › ${child.name}`,
    })),
  ]);
}
