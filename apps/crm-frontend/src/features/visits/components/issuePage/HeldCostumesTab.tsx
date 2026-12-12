import {
  Anchor,
  Badge,
  Box,
  Group,
  Paper,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import { CostumeCover } from "src/features/costumes/components/CostumeCover";
import { formatPhoneNumber } from "src/utils/formatters";
import {
  formatReturnDeadline,
  type HeldCostumeRow,
} from "../../utils/heldCostumes";

interface HeldCostumesTabProps {
  rows: HeldCostumeRow[];
  isMobile: boolean;
  onOpenVisit: (visitId: number) => void;
}

function HeldBadges({ row }: { row: HeldCostumeRow }) {
  if (!row.heldBy.overdue && !row.heldBy.conflict) return null;
  return (
    <Group gap={6}>
      {row.heldBy.overdue && (
        <Badge color="red" variant="filled">
          Просрочен
        </Badge>
      )}
      {row.heldBy.conflict && (
        <Badge color="orange" variant="filled">
          Вернут позже выдачи
        </Badge>
      )}
    </Group>
  );
}

function PhoneLink({ phone }: { phone: string }) {
  return (
    <Anchor href={`tel:${phone}`} onClick={(e) => e.stopPropagation()}>
      {formatPhoneNumber(phone)}
    </Anchor>
  );
}

const costumeTitle = (row: HeldCostumeRow) =>
  `${row.order.inventoryCode} · ${row.order.costumeName}`;

const neededLabel = (row: HeldCostumeRow) =>
  `${row.needed.issueTimeFrom}–${row.needed.issueTimeTo}`;

function HeldCard({
  row,
  onOpenVisit,
}: {
  row: HeldCostumeRow;
  onOpenVisit: (visitId: number) => void;
}) {
  return (
    <Paper
      withBorder
      p="md"
      radius="md"
      shadow="sm"
      style={{ cursor: "pointer" }}
      onClick={() => onOpenVisit(row.needed.visitId)}
    >
      <Stack gap="sm">
        <Group wrap="nowrap" align="flex-start">
          <CostumeCover url={row.order.coverThumbUrl} size={56} />
          <Box style={{ flex: 1, minWidth: 0 }}>
            <Text fw={700}>{costumeTitle(row)}</Text>
            <Text size="sm" c="dimmed">
              Нужен для #{row.needed.visitCode}, {neededLabel(row)},{" "}
              {row.order.childName}
            </Text>
          </Box>
        </Group>
        <Box>
          <Text size="sm" c="dimmed">
            Сейчас у клиента
          </Text>
          <Text fw={500}>
            {row.heldBy.clientName} · #{row.heldBy.visitCode}
          </Text>
          <PhoneLink phone={row.heldBy.clientPhone} />
          <Text size="sm">
            Вернуть до{" "}
            {formatReturnDeadline(
              row.heldBy.endDateTime,
              row.heldBy.returnTimeUntil,
            )}
          </Text>
        </Box>
        <HeldBadges row={row} />
      </Stack>
    </Paper>
  );
}

export function HeldCostumesTab({
  rows,
  isMobile,
  onOpenVisit,
}: HeldCostumesTabProps) {
  if (rows.length === 0) {
    return (
      <Paper withBorder p="xl" radius="md" bg="gray.0" ta="center">
        <Text c="dimmed" size="lg" fw={500}>
          Все костюмы на месте
        </Text>
      </Paper>
    );
  }

  if (isMobile) {
    return (
      <Stack gap="md">
        {rows.map((row) => (
          <HeldCard key={row.key} row={row} onOpenVisit={onOpenVisit} />
        ))}
      </Stack>
    );
  }

  return (
    <Paper withBorder radius="md" style={{ overflow: "hidden" }}>
      <Table.ScrollContainer minWidth={900}>
        <Table verticalSpacing="md" highlightOnHover>
          <Table.Thead bg="gray.1">
            <Table.Tr>
              <Table.Th>Костюм</Table.Th>
              <Table.Th>Нужен для визита</Table.Th>
              <Table.Th>Сейчас у клиента</Table.Th>
              <Table.Th>Вернуть до</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((row) => (
              <Table.Tr
                key={row.key}
                style={{ cursor: "pointer" }}
                onClick={() => onOpenVisit(row.needed.visitId)}
              >
                <Table.Td>
                  <Group wrap="nowrap">
                    <CostumeCover url={row.order.coverThumbUrl} size={48} />
                    <Text fw={500}>{costumeTitle(row)}</Text>
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Text fw={500}>#{row.needed.visitCode}</Text>
                  <Text size="sm" c="dimmed">
                    {neededLabel(row)} · {row.order.childName}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text fw={500}>{row.heldBy.clientName}</Text>
                  <Text size="sm" c="dimmed">
                    #{row.heldBy.visitCode}
                  </Text>
                  <PhoneLink phone={row.heldBy.clientPhone} />
                </Table.Td>
                <Table.Td>
                  {formatReturnDeadline(
                    row.heldBy.endDateTime,
                    row.heldBy.returnTimeUntil,
                  )}
                </Table.Td>
                <Table.Td>
                  <HeldBadges row={row} />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Paper>
  );
}
