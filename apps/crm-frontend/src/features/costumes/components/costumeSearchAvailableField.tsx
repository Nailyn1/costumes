import { useState, useMemo, memo } from "react";
import { Group, Select, Loader, Stack, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import type { CostumeSearchAvailableFieldProps } from "../types/costumeTypes";
import { useSearchAvailableCostumes } from "../hooks/useCostumes";
import { formatCostumeTraits } from "../utils/costumeTraits";
import { CostumeCover } from "./CostumeCover";

export const CostumeSearchAvailableField = memo(
  function CostumeSearchAvailableField({
    value,
    onSelect,
    error,
    startDateTime,
    endDateTime,
    issueTimeFrom,
    returnTimeUntil,
    excludeVisitId,
  }: CostumeSearchAvailableFieldProps) {
    const [search, setSearch] = useState("");
    const [debouncedSearch] = useDebouncedValue(search, 400);

    const apiStartDate = `${startDateTime}T${issueTimeFrom}`;
    const apiEndDate = `${endDateTime}T${returnTimeUntil}`;


    const { data, isLoading } = useSearchAvailableCostumes(
      debouncedSearch,
      apiStartDate,
      apiEndDate,
      excludeVisitId,
    );

    const selectData = useMemo(() => {
      return (
        data?.map((costume) => {
          const isIssued = costume.status === "issued";

          return {
            value: costume.costumeId.toString(),
            // Добавляем пометку прямо в текст для простого поиска
            label: `${costume.name} (${costume.inventoryCode})${isIssued ? " — [ЗАНЯТ]" : ""}`,
            // Отключаем возможность выбора, если статус "issued"
            disabled: isIssued,
            // Пробрасываем статус дальше для кастомного рендеринга
            status: costume.status,
          };
        }) || []
      );
    }, [data]);

    const handleChange = (val: string | null) => {
      if (!val) {
        onSelect(null);
        return;
      }
      const costume = data?.find((c) => c.costumeId.toString() === val);
      if (costume) {
        onSelect(costume);
        setSearch("");
      }
    };
    return (
      <Stack gap={6}>
        <Select
          label=""
          searchable
          searchValue={search}
          onSearchChange={setSearch}
          data={selectData}
          value={value}
          onChange={handleChange}
          error={error}
          nothingFoundMessage={isLoading ? "Поиск..." : "Костюмы не найдены"}
          rightSection={isLoading ? <Loader size="xs" /> : null}
          filter={({ options }) => options}
          renderOption={({ option }) => {
            const costume = data?.find((c) => c.costumeId.toString() === option.value);
            const traits = costume ? formatCostumeTraits(costume) : "";
            return (
              <Group gap="sm" wrap="nowrap">
                <CostumeCover url={costume?.coverThumbUrl} size={40} />
                <Stack gap={0}>
                  <Text size="sm">{option.label}</Text>
                  {traits && (
                    <Text size="xs" c="dimmed">
                      {traits}
                    </Text>
                  )}
                </Stack>
              </Group>
            );
          }}
        />
      </Stack>
    );
  },
);
