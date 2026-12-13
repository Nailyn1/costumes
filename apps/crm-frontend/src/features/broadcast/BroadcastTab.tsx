import { useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  Paper,
  Progress,
  Stack,
  Switch,
  Text,
  TextInput,
  Table,
  Title,
} from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import {
  BroadcastSettingsSchema,
  type BroadcastEstimateDto,
  type BroadcastPreviewResponseDto,
  type BroadcastRequestDto,
} from "@costumes/shared";
import { useBroadcast } from "./useBroadcast";
import {
  DEFAULT_BROADCAST_DRAFT,
  filterBroadcastCandidates,
  mergeDefaultSelection,
  useBroadcastDrafts,
} from "./broadcastDraft";

const statuses: Record<string, string> = {
  pending: "Ожидает",
  sent: "Отправлено",
  delivered: "Доставлено",
  read: "Прочитано",
  isConfirmed: "Подтверждено",
  failed: "Ошибка",
  skipped: "Пропущено",
  noAccount: "Нет WhatsApp",
};
const reasons: Record<string, string> = {
  whatsapp_offline:
    "WhatsApp отключён. После подключения нажмите «Продолжить».",
  send_errors: "Три ошибки отправки подряд.",
  manual: "Рассылка на паузе.",
  uncertain_delivery:
    "Результат одной из отправок не подтверждён. Повторять её автоматически не будем; можно продолжить остальных получателей.",
};

function Estimate({ value }: { value: BroadcastEstimateDto }) {
  const duration = (seconds: number) =>
    seconds < 60
      ? `${seconds} с`
      : `${Math.floor(seconds / 60)} мин${seconds % 60 ? ` ${seconds % 60} с` : ""}`;
  if (value.expectedSeconds === 0)
    return (
      <Text size="sm" c="dimmed">
        Без пауз между сообщениями · время зависит от отправки
      </Text>
    );
  return (
    <Text size="sm" c="dimmed">
      Примерно {duration(value.expectedSeconds)} · {duration(value.minSeconds)}–
      {duration(value.maxSeconds)}
      {!value.includesSendTime ? " плюс время отправки" : ""}
      {value.etaAt
        ? ` · закончим около ${new Date(value.etaAt).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" })}`
        : ""}
    </Text>
  );
}

export function BroadcastTab({ date }: { date: string | null }) {
  return <BroadcastContent key={date ?? "no-date"} date={date} />;
}

function BroadcastContent({ date }: { date: string | null }) {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const api = useBroadcast(date);
  const draft = useBroadcastDrafts((state) =>
    date
      ? (state.drafts[date] ?? DEFAULT_BROADCAST_DRAFT)
      : DEFAULT_BROADCAST_DRAFT,
  );
  const update = useBroadcastDrafts((state) => state.update);
  const [search, setSearch] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);
  const [preview, setPreview] = useState<{
    data: BroadcastPreviewResponseDto;
    request: BroadcastRequestDto;
    launch: boolean;
  } | null>(null);
  const [stopOpened, setStopOpened] = useState(false);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const form = useForm({
    initialValues: { closingTime: draft.settings.closingTime },
    validate: schemaResolver(BroadcastSettingsSchema),
    onValuesChange: (settings) => {
      if (date) update(date, { settings });
    },
  });
  useEffect(() => {
    if (!date || !api.candidates.data) return;
    const selected = mergeDefaultSelection(
      api.candidates.data.items,
      draft.selected,
    );
    if (JSON.stringify(selected) !== JSON.stringify(draft.selected))
      update(date, { selected });
  }, [date, api.candidates.data, draft.selected, update]);

  if (!date) return <Alert>Для рассылки выберите один день выдачи.</Alert>;
  if (api.candidates.isLoading || api.progress.isLoading) return <Loader />;
  if (api.candidates.isError || api.progress.isError)
    return (
      <Alert color="red">
        Не удалось загрузить рассылку.{" "}
        <Button
          variant="subtle"
          onClick={() => {
            void api.candidates.refetch();
            void api.progress.refetch();
          }}
        >
          Повторить
        </Button>
      </Alert>
    );
  const rows = api.candidates.data?.items ?? [];
  const selectedIds = rows
    .filter((row) => row.selectable && draft.selected[row.visitId])
    .map((row) => row.visitId);
  const visible = filterBroadcastCandidates(
    rows,
    search,
    draft.selected,
    onlySelected,
  );
  const progress = api.progress.data;
  const active = progress && ["running", "paused"].includes(progress.status);

  async function showPreview(
    ids: number[],
    launch: boolean,
    clientId?: number,
  ) {
    if ((await form.validate()).hasErrors) return;
    const request = {
      closingTime: form.values.closingTime,
      date: date!,
      visitIds: ids,
    };
    let data = await api.preview.mutateAsync(request);
    if (clientId !== undefined) {
      const recipients = data.recipients.filter(
        (recipient) => recipient.clientId === clientId,
      );
      data = {
        ...data,
        recipients,
        messageCount: recipients.length,
        visitCount: recipients.reduce(
          (sum, recipient) => sum + recipient.visitIds.length,
          0,
        ),
      };
    }
    setPreview({ data, request, launch });
  }

  return (
    <Stack>
      {progress && (active || dismissed !== progress.id) ? (
        <Paper withBorder p="md">
          <Stack>
            <Title order={4}>
              {progress.status === "running"
                ? "Рассылка выполняется"
                : progress.status === "paused"
                  ? "Рассылка приостановлена"
                  : progress.status === "stopped"
                    ? "Рассылка остановлена"
                    : "Рассылка завершена"}
            </Title>
            <Progress
              value={
                progress.total
                  ? ((progress.total - progress.pending) / progress.total) * 100
                  : 0
              }
            />
            <Text>
              Отправлено {progress.sent} из {progress.total} · ожидает{" "}
              {progress.pending} · пропущено {progress.skipped} · ошибок{" "}
              {progress.failed} · нет WhatsApp {progress.noAccount}
              {progress.uncertain
                ? ` · результат неизвестен ${progress.uncertain}`
                : ""}
            </Text>
            {progress.status === "running" && (
              <Estimate value={progress.estimate} />
            )}
            {progress.pausedReason && (
              <Alert color="orange">{reasons[progress.pausedReason]}</Alert>
            )}
            <Group>
              {active ? (
                <>
                  <Button
                    loading={api.control.isPending}
                    onClick={() =>
                      api.control.mutate({
                        id: progress.id,
                        action:
                          progress.status === "paused" ? "resume" : "pause",
                      })
                    }
                  >
                    {progress.status === "paused" ? "Продолжить" : "Пауза"}
                  </Button>
                  <Button
                    color="red"
                    variant="light"
                    onClick={() => setStopOpened(true)}
                  >
                    Остановить
                  </Button>
                </>
              ) : (
                <Button
                  onClick={() => {
                    setDismissed(progress.id);
                    void api.candidates.refetch();
                  }}
                >
                  Новая рассылка
                </Button>
              )}
            </Group>
            {progress.recipients.map((recipient) => (
              <Group key={recipient.notificationId} justify="space-between">
                <Text size="sm">
                  {recipient.clientName} · {recipient.visitCodes.join(", ")}
                </Text>
                <Stack gap={0}>
                  <Badge
                    color={
                      recipient.attemptStatus === "uncertain" ||
                      recipient.status === "failed"
                        ? "red"
                        : "gray"
                    }
                  >
                    {recipient.attemptStatus === "uncertain"
                      ? "Результат неизвестен"
                      : statuses[recipient.status]}
                  </Badge>
                  {recipient.skipReason && (
                    <Text size="xs">
                      {recipient.skipReason === "stopped"
                        ? "Рассылка остановлена"
                        : "Бронь уже не актуальна"}
                    </Text>
                  )}
                  {recipient.errorText && (
                    <Text size="xs" c="red">
                      {recipient.errorText}
                    </Text>
                  )}
                </Stack>
              </Group>
            ))}
          </Stack>
        </Paper>
      ) : (
        <>
          <TextInput
            label="Сегодня работаем до"
            placeholder="19:00"
            required
            {...form.getInputProps("closingTime")}
          />
          <TextInput
            label="Поиск по получателям"
            placeholder="Код, клиент, ребёнок, костюм, телефон"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
          <Group>
            <Button
              variant="light"
              onClick={() =>
                update(date, {
                  selected: {
                    ...draft.selected,
                    ...Object.fromEntries(
                      visible
                        .filter((row) => row.selectable)
                        .map((row) => [row.visitId, true]),
                    ),
                  },
                })
              }
            >
              Выбрать все
            </Button>
            <Button
              variant="subtle"
              onClick={() =>
                update(date, {
                  selected: {
                    ...draft.selected,
                    ...Object.fromEntries(
                      visible.map((row) => [row.visitId, false]),
                    ),
                  },
                })
              }
            >
              Снять все
            </Button>
            <Switch
              label="Только выбранные"
              checked={onlySelected}
              onChange={(event) => setOnlySelected(event.currentTarget.checked)}
            />
          </Group>
          <Group justify="space-between">
            <Text>
              Выбрано визитов: {selectedIds.length} из {rows.length} · клиентов:{" "}
              {
                new Set(
                  rows
                    .filter((row) => selectedIds.includes(row.visitId))
                    .map((row) => row.client.id),
                ).size
              }
            </Text>
            <Button
              disabled={!selectedIds.length}
              loading={api.preview.isPending}
              onClick={() => {
                void showPreview(selectedIds, true).catch(() => undefined);
              }}
            >
              Отправить приглашения
            </Button>
          </Group>
          {!visible.length && <Text c="dimmed">Подходящих визитов нет</Text>}
          {!isMobile && visible.length > 0 && (
            <Table.ScrollContainer minWidth={700}>
              <Table verticalSpacing="sm" striped>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Выбор</Table.Th>
                    <Table.Th>Визит и клиент</Table.Th>
                    <Table.Th>Костюмы и подсказки</Table.Th>
                    <Table.Th>Текст</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {visible.map((row) => (
                    <Table.Tr key={row.visitId}>
                      <Table.Td>
                        <Checkbox
                          aria-label={`Выбрать визит ${row.visitCode}`}
                          disabled={!row.selectable}
                          checked={!!draft.selected[row.visitId]}
                          onChange={(event) =>
                            update(date, {
                              selected: {
                                ...draft.selected,
                                [row.visitId]: event.currentTarget.checked,
                              },
                            })
                          }
                        />
                      </Table.Td>
                      <Table.Td>
                        <Text fw={600}>
                          #{row.visitCode} · {row.client.name}
                        </Text>
                        <Text size="sm">
                          {row.issueTimeFrom}–{row.issueTimeTo} ·{" "}
                          {row.client.phone}
                        </Text>
                        <Text size="sm">{row.children.join(", ")}</Text>
                      </Table.Td>
                      <Table.Td>
                        <Stack gap={4}>
                          <Text size="sm">
                            {row.costumes
                              .map(
                                (costume) =>
                                  `${costume.inventoryCode} ${costume.name}`,
                              )
                              .join(", ")}
                          </Text>
                          {!row.hasPreviousDelivery && (
                            <Text size="xs" c="orange">
                              Нет подтверждённой доставки прежних сообщений
                            </Text>
                          )}
                          {row.costumes
                            .filter((costume) => costume.heldBy)
                            .map((costume) => (
                              <Text
                                size="xs"
                                c="orange"
                                key={costume.costumeId}
                              >
                                {costume.inventoryCode}: у клиента до{" "}
                                {costume.heldBy!.endDateTime}{" "}
                                {costume.heldBy!.returnTimeUntil}
                              </Text>
                            ))}
                          {row.noWhatsapp && (
                            <Badge color="red">Нет WhatsApp</Badge>
                          )}
                          {row.alreadySent && (
                            <Badge color="green">Уже отправляли</Badge>
                          )}
                        </Stack>
                      </Table.Td>
                      <Table.Td>
                        <Button
                          size="xs"
                          variant="subtle"
                          onClick={() => {
                            void showPreview(
                              selectedIds.includes(row.visitId)
                                ? selectedIds
                                : [row.visitId],
                              false,
                              row.client.id,
                            ).catch(() => undefined);
                          }}
                        >
                          Текст
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
          {isMobile &&
            visible.map((row) => (
              <Paper key={row.visitId} withBorder p="sm">
                <Group
                  align="start"
                  wrap={isMobile ? "wrap" : "nowrap"}
                  justify="space-between"
                >
                  <Checkbox
                    aria-label={`Выбрать визит ${row.visitCode}`}
                    disabled={!row.selectable}
                    checked={!!draft.selected[row.visitId]}
                    onChange={(event) =>
                      update(date, {
                        selected: {
                          ...draft.selected,
                          [row.visitId]: event.currentTarget.checked,
                        },
                      })
                    }
                  />
                  <Stack gap={4} flex={1}>
                    <Text fw={600}>
                      #{row.visitCode} · {row.client.name} · {row.issueTimeFrom}
                      –{row.issueTimeTo}
                    </Text>
                    <Text size="sm">
                      {row.client.phone} · {row.children.join(", ")}
                    </Text>
                    <Text size="sm">
                      {row.costumes
                        .map(
                          (costume) =>
                            `${costume.inventoryCode} ${costume.name}`,
                        )
                        .join(", ")}
                    </Text>
                    <Group gap="xs">
                      {!row.hasPreviousDelivery && (
                        <Text size="xs" c="orange">
                          Нет подтверждённой доставки прежних сообщений
                        </Text>
                      )}
                      {row.costumes
                        .filter((costume) => costume.heldBy)
                        .map((costume) => (
                          <Text key={costume.costumeId} size="xs" c="orange">
                            {costume.inventoryCode}: у клиента до{" "}
                            {costume.heldBy!.endDateTime}{" "}
                            {costume.heldBy!.returnTimeUntil}
                          </Text>
                        ))}
                      {row.noWhatsapp && (
                        <Badge color="red">Нет WhatsApp</Badge>
                      )}
                      {row.alreadySent && (
                        <Badge color="green">Уже отправляли</Badge>
                      )}
                    </Group>
                  </Stack>
                  <Button
                    size="xs"
                    variant="subtle"
                    onClick={() => {
                      const ids = selectedIds.includes(row.visitId)
                        ? selectedIds
                        : [row.visitId];
                      void showPreview(ids, false, row.client.id).catch(
                        () => undefined,
                      );
                    }}
                  >
                    Текст
                  </Button>
                </Group>
              </Paper>
            ))}
        </>
      )}
      <Modal
        opened={preview !== null}
        onClose={() => setPreview(null)}
        title={preview?.launch ? "Подтверждение рассылки" : "Превью сообщения"}
        fullScreen={!!isMobile && !preview?.launch}
        size={preview?.launch ? "sm" : "lg"}
      >
        <Stack>
          {preview && (
            <>
              <Text>Получателей: {preview.data.messageCount}</Text>
              <Estimate value={preview.data.estimate} />
              {!preview.launch &&
                preview.data.recipients.map((recipient) => (
                  <Paper key={recipient.clientId} withBorder p="sm">
                    <Text fw={600}>{recipient.clientName}</Text>
                    <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                      {recipient.message}
                    </Text>
                  </Paper>
                ))}
              {preview.launch && (
                <Button
                  loading={api.create.isPending}
                  onClick={() => {
                    void api.create
                      .mutateAsync(preview.request)
                      .then(() => setPreview(null))
                      .catch(() => undefined);
                  }}
                >
                  Запустить рассылку
                </Button>
              )}
            </>
          )}
        </Stack>
      </Modal>
      <Modal
        opened={stopOpened}
        onClose={() => setStopOpened(false)}
        title="Остановить рассылку?"
      >
        <Stack>
          <Text>
            Ожидающие сообщения будут пропущены. Уже начатая отправка может
            завершиться.
          </Text>
          <Button
            color="red"
            loading={api.control.isPending}
            onClick={() => {
              if (progress)
                void api.control
                  .mutateAsync({ id: progress.id, action: "stop" })
                  .then(() => setStopOpened(false))
                  .catch(() => undefined);
            }}
          >
            Остановить рассылку
          </Button>
        </Stack>
      </Modal>
    </Stack>
  );
}
