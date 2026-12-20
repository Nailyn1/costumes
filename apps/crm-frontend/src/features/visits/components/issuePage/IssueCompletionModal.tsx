import { Alert, Button, Group, Modal, Paper, SimpleGrid, Stack, Text, ThemeIcon } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconCheck, IconFileDescription } from "@tabler/icons-react";
import type { QuickIssueVisitRequestDto, VisitReadDetailDto } from "@costumes/shared";
import { useVisitReadDetail } from "../../hooks/useVisitReads";
import { formatVisitDate, formatVisitMoney } from "../../utils/visitReadFormatters";

type IssuedCostume = Pick<VisitReadDetailDto["orders"][number], "orderId" | "childName" | "costumeName">;

export type IssueCompletion = Pick<
  QuickIssueVisitRequestDto,
  "visitCode" | "endDateTime" | "returnTimeUntil" | "deposit"
> & ({ orders: IssuedCostume[] } | { visitId: number });

export function IssueCompletionModal({
  issue,
  onClose,
}: {
  issue: IssueCompletion | null;
  onClose: () => void;
}) {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const visit = useVisitReadDetail(issue && "visitId" in issue ? issue.visitId : null);
  const orders = issue && "orders" in issue ? issue.orders : visit.data?.orders;
  const deposit = issue?.deposit;
  const hasDeposit = deposit?.type === "cash" || deposit?.type === "document";
  const depositLabel = deposit?.type === "cash"
    ? formatVisitMoney(deposit.amount ?? 0)
    : deposit?.type === "document" ? "Документ" : "Без залога";

  return (
    <Modal
      opened={issue !== null}
      onClose={onClose}
      title={<Text fw={700}>Костюмы выданы</Text>}
      fullScreen={isMobile}
      size="md"
      closeOnClickOutside={false}
    >
      {issue && (
        <Stack gap="lg">
          <Paper withBorder radius="md" p="md">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md">
              <Group gap="sm" wrap="nowrap">
                <ThemeIcon color="green" variant="light" size="lg" radius="xl">
                  <IconCheck size={20} />
                </ThemeIcon>
                <Stack gap={0}>
                  <Text size="sm" c="dimmed">Код визита</Text>
                  <Text size="xl" fw={700}>#{issue.visitCode}</Text>
                </Stack>
              </Group>
              <Stack gap={0}>
                <Text size="sm" c="dimmed">Вернуть костюмы</Text>
                <Text fw={600}>
                  {formatVisitDate(issue.endDateTime)} до {issue.returnTimeUntil}
                </Text>
              </Stack>
            </SimpleGrid>
          </Paper>

          <Stack gap="xs">
            <Text fw={700}>Дети и костюмы</Text>
            {orders?.map((order) => (
              <Paper key={order.orderId} withBorder radius="md" p="sm">
                <Text fw={700}>{order.childName}</Text>
                <Text size="sm">{order.costumeName}</Text>
              </Paper>
            ))}
            {!orders && (visit.isError ? (
              <Alert color="orange">
                <Stack gap="xs" align="flex-start">
                  <Text size="sm">Не удалось загрузить имена детей и костюмы.</Text>
                  <Button variant="default" size="xs" onClick={() => void visit.refetch()} loading={visit.isFetching}>
                    Загрузить повторно
                  </Button>
                </Stack>
              </Alert>
            ) : (
              <Text size="sm" c="dimmed" role="status">Загружаем имена детей и костюмы…</Text>
            ))}
          </Stack>

          {hasDeposit ? (
            <Alert
              variant="light"
              color="blue"
              radius="md"
              icon={<IconFileDescription size={20} />}
              title="Подпишите документы по залогу"
            >
              <Text size="sm">Залог: <Text span fw={700}>{depositLabel}</Text></Text>
            </Alert>
          ) : (
            <Text c="dimmed">{depositLabel}</Text>
          )}

          <Button fullWidth size="lg" onClick={onClose}>Готово</Button>
        </Stack>
      )}
    </Modal>
  );
}
