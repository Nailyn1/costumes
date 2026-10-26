import {
  Text,
  Paper,
  Stack,
  Box,
  TextInput,
  Loader,
  Center,
  Group,
  Select,
  NumberInput,
  Switch,
  Button,
} from "@mantine/core";
import { useDebouncedValue, useDisclosure } from "@mantine/hooks";
import { IconCategory, IconSearch } from "@tabler/icons-react";
import React, { useState } from "react";
import { InView } from "react-intersection-observer";
import { AddButton } from "src/components/AddButtonWithModal";

import { CostumeAvailabilityModal } from "src/features/costumes/components/CostumeAvailabilityModal";
import { CostumeResultCard } from "src/features/costumes/components/CostumeResultCard";
import { CostumeCreateForm } from "src/features/costumes/components/costumeCreate";
import { CostumeCategoriesModal } from "src/features/costumes/components/CostumeCategoriesModal";
import { CostumeEditModal } from "src/features/costumes/components/CostumeEditModal";
import { GenderToggle } from "src/features/costumes/components/CostumeCatalogFields";
import { categorySelectData, useCostumeCategories } from "src/features/costumes/hooks/useCostumeCategories";
import type { CostumeCatalogFilters, SelectedCostumeData } from "src/features/costumes/types/costumeTypes";
import type { CostumeGenderDto } from "@costumes/shared";
import {
  useCostumeList,
  useSearchCostume,
} from "src/features/costumes/hooks/useCostumes";

export function CostumesPage() {
  const [query, setQuery] = useState("");
  const [debouncedQuery] = useDebouncedValue(query, 400);

  const [detailsOpened, { open: openDetails, close: closeDetails }] =
    useDisclosure(false);
  const [selectedCostumeId, setSelectedCostumeId] = useState<number | null>(
    null,
  );

  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [gender, setGender] = useState<CostumeGenderDto | null>(null);
  const [height, setHeight] = useState<number | "">("");
  const [withoutCategory, setWithoutCategory] = useState(false);
  const [categoriesOpened, { open: openCategories, close: closeCategories }] = useDisclosure(false);
  const [editing, setEditing] = useState<SelectedCostumeData | null>(null);
  const categories = useCostumeCategories();

  const filters: CostumeCatalogFilters = {
    ...(withoutCategory ? { withoutCategory: true } : categoryId ? { categoryId: Number(categoryId) } : {}),
    ...(gender ? { gender } : {}),
    ...(height !== "" && height >= 50 && height <= 200 ? { height } : {}),
  };

  const { data: searchResults, isFetching: isSearchFetching } =
    useSearchCostume(debouncedQuery, filters);
  const {
    data: allCostumes,
    isLoading: isAllLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useCostumeList(filters);

  const handleSelectCostume = (id: number) => {
    setSelectedCostumeId(id);
    openDetails();
  };

  return (
    <Stack gap="lg">
      <AddButton
        title="Костюмы"
        description="Управление каталогом и поиск"
        modalTitle="Новый костюм"
        renderCreateForm={(close) => (
          <CostumeCreateForm
            onCreated={() => {
              close();
              setQuery("");
            }}
            buttonText="Создать"
          />
        )}
      />

      <Paper withBorder p="md" radius="md" shadow="sm">
        <TextInput
          placeholder="Начните вводить название костюма или код..."
          size="md"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          leftSection={<IconSearch size={18} />}
          rightSection={isSearchFetching ? <Loader size="xs" /> : null}
        />
      </Paper>

      <Paper withBorder p="md" radius="md">
        <Stack gap="xs">
          <Group gap="xs" align="flex-end">
            <Select
              label="Категория"
              placeholder="Любая"
              data={categorySelectData(categories.data)}
              value={categoryId}
              onChange={setCategoryId}
              disabled={withoutCategory}
              clearable
              searchable
              style={{ flex: 1, minWidth: 180 }}
            />
            <NumberInput
              label="Рост ребёнка, см"
              min={50}
              max={200}
              allowDecimal={false}
              hideControls
              inputMode="numeric"
              value={height}
              onChange={(value) => setHeight(typeof value === "number" ? value : "")}
              w={140}
            />
            <GenderToggle value={gender} onChange={setGender} />
          </Group>
          <Group justify="space-between">
            <Switch
              label="Без категории"
              checked={withoutCategory}
              onChange={(event) => setWithoutCategory(event.currentTarget.checked)}
            />
            <Button variant="light" size="xs" leftSection={<IconCategory size={16} />} onClick={openCategories}>
              Категории
            </Button>
          </Group>
        </Stack>
      </Paper>

      <Stack gap="xs">
        {query.trim().length >= 2 ? (
          <>
            {searchResults?.map((item) => (
              <CostumeResultCard
                key={item.costumeId}
                costume={item}
                onClick={() => handleSelectCostume(item.costumeId)}
                onEdit={() => setEditing(item)}
              />
            ))}

            {!isSearchFetching && searchResults?.length === 0 && (
              <Text size="sm" c="dimmed" ta="center" mt="xl">
                Костюмы не найдены
              </Text>
            )}
          </>
        ) : query.length > 0 ? (
          <Text size="xs" c="dimmed" ta="center">
            Введите минимум 2 символа для поиска...
          </Text>
        ) : (
          <>
            {isAllLoading ? (
              <Center mt="xl">
                <Loader type="dots" />
              </Center>
            ) : (
              <>
                {allCostumes?.pages.map((page, i) => (
                  <React.Fragment key={i}>
                    {page.items.map((item) => (
                      <CostumeResultCard
                        key={item.costumeId}
                        costume={item}
                        onClick={() => handleSelectCostume(item.costumeId)}
                        onEdit={() => setEditing(item)}
                      />
                    ))}
                  </React.Fragment>
                ))}

                <InView
                  onChange={(inView) => {
                    if (inView && hasNextPage && !isFetchingNextPage) {
                      fetchNextPage();
                    }
                  }}
                >
                  <Box h={20} />
                </InView>

                {isFetchingNextPage && (
                  <Center p="sm">
                    <Loader size="sm" type="dots" />
                  </Center>
                )}
              </>
            )}
          </>
        )}
      </Stack>

      <CostumeCategoriesModal opened={categoriesOpened} onClose={closeCategories} />
      {editing && (
        <CostumeEditModal costume={editing} opened onClose={() => setEditing(null)} />
      )}

      {selectedCostumeId && (
        <CostumeAvailabilityModal
          opened={detailsOpened}
          onClose={closeDetails}
          costumeId={selectedCostumeId}
        />
      )}
    </Stack>
  );
}
