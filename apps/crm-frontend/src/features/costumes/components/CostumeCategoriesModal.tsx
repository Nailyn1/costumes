import { useState } from "react";
import { ActionIcon, Button, Divider, Group, Loader, Modal, Stack, Text, TextInput } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconArrowDown, IconArrowUp, IconCheck, IconEdit, IconPlus, IconTrash, IconX } from "@tabler/icons-react";
import type { CostumeCategoryNodeDto } from "@costumes/shared";
import {
  useCostumeCategories,
  useCreateCostumeCategory,
  useDeleteCostumeCategory,
  useUpdateCostumeCategory,
} from "../hooks/useCostumeCategories";

interface Row {
  id: number;
  name: string;
  sortOrder: number;
}

interface CategoryRowProps {
  row: Row;
  siblings: Row[];
  indent?: boolean;
  onAddChild?: () => void;
  onDelete: (row: Row) => void;
}

function CategoryRow({ row, siblings, indent, onAddChild, onDelete }: CategoryRowProps) {
  const update = useUpdateCostumeCategory();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(row.name);
  const index = siblings.findIndex((item) => item.id === row.id);

  const save = () => {
    const trimmed = name.trim();
    if (trimmed === row.name) return setEditing(false);
    update.mutate({ categoryId: row.id, data: { name: trimmed } }, { onSuccess: () => setEditing(false) });
  };

  // Порядок — это sortOrder: меняем его местами с соседом
  const move = (step: -1 | 1) => {
    const neighbour = siblings[index + step];
    if (!neighbour) return;
    update.mutate({ categoryId: row.id, data: { sortOrder: neighbour.sortOrder } });
    update.mutate({ categoryId: neighbour.id, data: { sortOrder: row.sortOrder } });
  };

  return (
    <Group gap="xs" wrap="nowrap" pl={indent ? "lg" : 0}>
      {editing ? (
        <>
          <TextInput
            aria-label="Название категории"
            size="xs"
            value={name}
            maxLength={40}
            style={{ flex: 1 }}
            onChange={(event) => setName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") save();
              if (event.key === "Escape") setEditing(false);
            }}
            autoFocus
          />
          <ActionIcon variant="light" aria-label="Сохранить название" loading={update.isPending} onClick={save}>
            <IconCheck size={16} />
          </ActionIcon>
          <ActionIcon variant="subtle" color="gray" aria-label="Отмена" onClick={() => setEditing(false)}>
            <IconX size={16} />
          </ActionIcon>
        </>
      ) : (
        <>
          <Text fw={indent ? 400 : 600} style={{ flex: 1 }}>
            {row.name}
          </Text>
          <ActionIcon variant="subtle" color="gray" aria-label={`Выше: ${row.name}`} disabled={index <= 0} onClick={() => move(-1)}>
            <IconArrowUp size={16} />
          </ActionIcon>
          <ActionIcon
            variant="subtle"
            color="gray"
            aria-label={`Ниже: ${row.name}`}
            disabled={index === siblings.length - 1}
            onClick={() => move(1)}
          >
            <IconArrowDown size={16} />
          </ActionIcon>
          {onAddChild && (
            <ActionIcon variant="subtle" aria-label={`Добавить подкатегорию: ${row.name}`} onClick={onAddChild}>
              <IconPlus size={16} />
            </ActionIcon>
          )}
          <ActionIcon variant="subtle" color="gray" aria-label={`Переименовать: ${row.name}`} onClick={() => setEditing(true)}>
            <IconEdit size={16} />
          </ActionIcon>
          <ActionIcon variant="subtle" color="red" aria-label={`Удалить: ${row.name}`} onClick={() => onDelete(row)}>
            <IconTrash size={16} />
          </ActionIcon>
        </>
      )}
    </Group>
  );
}

function AddCategoryForm({ parentId, onDone }: { parentId?: number; onDone: () => void }) {
  const create = useCreateCostumeCategory();
  const [name, setName] = useState("");
  const submit = () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) return;
    create.mutate({ name: trimmed, parentId }, { onSuccess: () => { setName(""); onDone(); } });
  };
  return (
    <Group gap="xs" wrap="nowrap">
      <TextInput
        aria-label={parentId ? "Название подкатегории" : "Название основной категории"}
        placeholder={parentId ? "Новая подкатегория" : "Новая основная категория"}
        size="xs"
        value={name}
        maxLength={40}
        style={{ flex: 1 }}
        onChange={(event) => setName(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") submit();
        }}
        autoFocus={parentId !== undefined}
      />
      <Button size="xs" loading={create.isPending} disabled={name.trim().length < 2} onClick={submit}>
        Добавить
      </Button>
    </Group>
  );
}

/** Управление справочником: основные категории и подкатегории, переименование, порядок, удаление. */
export function CostumeCategoriesModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const isMobile = useMediaQuery("(max-width: 48em)");
  const categories = useCostumeCategories(opened);
  const remove = useDeleteCostumeCategory();
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<Row | null>(null);

  const mainRows: Row[] = (categories.data ?? []).map(({ id, name, sortOrder }) => ({ id, name, sortOrder }));

  const confirmDelete = () => {
    if (!toDelete) return;
    // Ошибка 409 («есть подкатегории») показывается общим обработчиком; окно закрываем в любом случае
    remove.mutate(toDelete.id, { onSettled: () => setToDelete(null) });
  };

  const renderNode = (node: CostumeCategoryNodeDto) => (
    <Stack key={node.id} gap={6}>
      <CategoryRow row={node} siblings={mainRows} onAddChild={() => setAddingTo(node.id)} onDelete={setToDelete} />
      {node.children.map((child) => (
        <CategoryRow key={child.id} row={child} siblings={node.children} indent onDelete={setToDelete} />
      ))}
      {addingTo === node.id && (
        <Group pl="lg">
          <AddCategoryForm parentId={node.id} onDone={() => setAddingTo(null)} />
        </Group>
      )}
      <Divider />
    </Stack>
  );

  return (
    <>
      <Modal opened={opened} onClose={onClose} fullScreen={isMobile} size="lg" title="Категории костюмов">
        <Stack gap="sm">
          {categories.isPending ? <Loader size="sm" /> : categories.data?.map(renderNode)}
          {categories.data?.length === 0 && (
            <Text size="sm" c="dimmed">
              Категорий пока нет.
            </Text>
          )}
          <AddCategoryForm onDone={() => undefined} />
          <Text size="xs" c="dimmed">
            Удалить категорию с подкатегориями нельзя. Костюмы удалённой категории остаются без категории.
          </Text>
        </Stack>
      </Modal>
      <Modal opened={toDelete !== null} onClose={() => setToDelete(null)} title="Удаление категории" centered>
        <Text size="sm" mb="lg">
          Удалить категорию <b>{toDelete?.name}</b>? Её костюмы останутся без категории.
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={() => setToDelete(null)}>
            Отмена
          </Button>
          <Button color="red" loading={remove.isPending} onClick={confirmDelete}>
            Удалить
          </Button>
        </Group>
      </Modal>
    </>
  );
}
