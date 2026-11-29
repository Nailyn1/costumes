import { useState } from "react";
import { ActionIcon, Button, Group, NumberInput, Stack, Text, TextInput } from "@mantine/core";
import { IconPlus, IconX } from "@tabler/icons-react";
import {
  COSTUME_PART_SUGGESTIONS,
  MAX_COSTUME_PARTS,
  isSameCostumePartName,
  type CostumePartDto,
} from "@costumes/shared";

interface CostumePartsEditorProps {
  value: CostumePartDto[];
  onChange: (parts: CostumePartDto[]) => void;
  error?: React.ReactNode;
}

/**
 * Состав: только то, что можно потерять или забыть положить. Выбранные части — строки
 * с количеством; подсказки добавляются одним нажатием, «своё» — в поле ниже.
 */
export function CostumePartsEditor({ value, onChange, error }: CostumePartsEditorProps) {
  const [custom, setCustom] = useState("");
  const has = (name: string) => value.some((part) => isSameCostumePartName(part.name, name));
  const full = value.length >= MAX_COSTUME_PARTS;

  const add = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || has(trimmed) || full) return;
    onChange([...value, { name: trimmed, qty: 1 }]);
  };

  const addCustom = () => {
    add(custom);
    setCustom("");
  };

  return (
    <Stack gap="xs">
      <Text size="sm" fw={500}>
        Состав
      </Text>
      {value.length === 0 ? (
        <Text size="xs" c="dimmed">
          Не указан. Добавляйте только то, что можно потерять или забыть положить в пакет.
        </Text>
      ) : (
        value.map((part, index) => (
          <Group key={part.name} gap="xs" wrap="nowrap">
            <Text size="sm" style={{ flex: 1 }}>
              ✓ {part.name}
            </Text>
            <NumberInput
              aria-label={`Количество: ${part.name}`}
              value={part.qty}
              min={1}
              max={20}
              allowDecimal={false}
              clampBehavior="strict"
              w={72}
              size="xs"
              onChange={(next) =>
                onChange(
                  value.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, qty: typeof next === "number" ? next : 1 } : item,
                  ),
                )
              }
            />
            <ActionIcon
              variant="subtle"
              color="gray"
              aria-label={`Убрать: ${part.name}`}
              onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}
            >
              <IconX size={16} />
            </ActionIcon>
          </Group>
        ))
      )}

      <Group gap={6}>
        {COSTUME_PART_SUGGESTIONS.filter((name) => !has(name)).map((name) => (
          <Button
            key={name}
            size="compact-xs"
            variant="light"
            leftSection={<IconPlus size={12} />}
            disabled={full}
            onClick={() => add(name)}
          >
            {name}
          </Button>
        ))}
      </Group>

      <Group gap="xs" wrap="nowrap">
        <TextInput
          placeholder="Своё: например, «Хвост»"
          aria-label="Своя часть состава"
          value={custom}
          maxLength={40}
          size="xs"
          style={{ flex: 1 }}
          onChange={(event) => setCustom(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              // Enter в этом поле добавляет часть, а не создаёт костюм
              event.preventDefault();
              event.stopPropagation();
              addCustom();
            }
          }}
        />
        <Button size="xs" variant="default" onClick={addCustom} disabled={full || !custom.trim()}>
          Добавить
        </Button>
      </Group>
      {error && (
        <Text size="xs" c="red">
          {error}
        </Text>
      )}
    </Stack>
  );
}
