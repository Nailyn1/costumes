import {
  Title,
  Table,
  Text,
  Paper,
  Stack,
  Box,
  Center,
  Loader,
  Tabs,
  Badge,
  Group,
} from "@mantine/core";
import { useDisclosure, useMediaQuery } from "@mantine/hooks";
import dayjs from "dayjs";
import { useState } from "react";
import { IssueDesktopTable } from "src/features/visits/components/issuePage/IssueDesktopTable";
import { IssueMobileCards } from "src/features/visits/components/issuePage/IssueMobileCards";
import { IssueFilters } from "src/features/visits/components/VisitFilters";
import {
  useIssueSheet,
  useReservedVisits,
  useVisitForIssue,
} from "src/features/visits/hooks/useVisits";
import { InView } from "react-intersection-observer";
import type { GetReservedParams } from "src/features/visits/services/visits.service";
import type { ReservedVisitItem } from "src/features/visits/types/visitTypes";
import { IssueModal } from "src/features/visits/components/issuePage/IssueModal";
import { IssueSearchInput } from "src/features/visits/components/issuePage/IssueSearchInput";
import { IssueSheetPdfButton } from "src/features/visits/issueSheet/IssueSheetPdfButton";
import { HeldCostumesTab } from "src/features/visits/components/issuePage/HeldCostumesTab";
import {
  collectHeldCostumes,
  ISSUE_SHEET_MAX_DAYS,
  issueSheetPeriod,
} from "src/features/visits/utils/heldCostumes";
import { BroadcastTab } from "src/features/broadcast/BroadcastTab";

export function IssuePage() {
  const isMobile = useMediaQuery("(max-width: 768px)");

  const todayStr = dayjs().format("YYYY-MM-DD");
  const [preset, setPreset] = useState<string>("today");
  const [filters, setFilters] = useState<GetReservedParams>({
    startDate: todayStr,
    endDate: todayStr,
  });
  const isCustomEmpty =
    preset === "custom" && !filters.startDate && !filters.endDate;
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useReservedVisits(filters, !isCustomEmpty);

  const allVisits = data?.pages.flatMap((page) => page.items) || [];

  const sheetPeriod = issueSheetPeriod(filters);
  const { data: issueSheet, isLoading: isSheetLoading } =
    useIssueSheet(sheetPeriod);
  const heldRows = collectHeldCostumes(issueSheet?.visits ?? []);

  const [opened, { open, close }] = useDisclosure(false);
  const [selectedVisitId, setSelectedVisitId] = useState<number | null>(null);

  const {
    data: visitDetails,
    isLoading: isVisitLoading,
    isError: isVisitError,
  } = useVisitForIssue(selectedVisitId);

  const handleOpenVisit = (visit: ReservedVisitItem) => {
    setSelectedVisitId(visit.visitId);
    open();
  };

  const handleOpenVisitById = (id: number) => {
    setSelectedVisitId(id);
    open();
  };

  const handleCloseModal = () => {
    setSelectedVisitId(null);
    close();
  };

  return (
    <Stack gap="lg">
      <Group justify="space-between" wrap="nowrap">
        <Title order={isMobile ? 3 : 2}>Выдача костюмов</Title>
        <IssueSheetPdfButton sheet={issueSheet} compact={!!isMobile} />
      </Group>

      <Paper withBorder p="md" radius="md" shadow="xs">
        <IssueSearchInput onSelectVisit={handleOpenVisitById} />
      </Paper>

      <IssueFilters
        filters={filters}
        onChange={setFilters}
        preset={preset}
        onPresetChange={setPreset}
      />
      <Tabs defaultValue="queue" keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="queue">К выдаче</Tabs.Tab>
          <Tabs.Tab
            value="held"
            rightSection={
              heldRows.length > 0 ? (
                <Badge color="orange" circle>
                  {heldRows.length}
                </Badge>
              ) : null
            }
          >
            Ещё в прокате
          </Tabs.Tab>
          <Tabs.Tab value="broadcast">Рассылка</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="queue">
          <Box>
            {isLoading && allVisits.length === 0 ? (
              <Text p="md" c="dimmed" ta="center">
                Загрузка данных...
              </Text>
            ) : allVisits.length === 0 ? (
              <Paper withBorder p="xl" radius="md" bg="gray.0" ta="center">
                <Text c="dimmed" size="lg" fw={500}>
                  На эти даты заказов нет
                </Text>
              </Paper>
            ) : isMobile ? (
              <IssueMobileCards
                items={allVisits}
                onOpenVisit={handleOpenVisit}
              />
            ) : (
              <Paper withBorder radius="md" style={{ overflow: "hidden" }}>
                <Table.ScrollContainer minWidth={800}>
                  <IssueDesktopTable
                    items={allVisits}
                    onOpenVisit={handleOpenVisit}
                  />
                </Table.ScrollContainer>
              </Paper>
            )}
          </Box>

          <InView
            as="div"
            rootMargin="100px"
            onChange={(inView) => {
              if (inView && hasNextPage && !isFetchingNextPage) {
                fetchNextPage();
              }
            }}
          >
            <div style={{ height: 10, width: "100%" }} />
          </InView>
          {isFetchingNextPage && (
            <Center p="md">
              <Loader color="blue" type="dots" />
            </Center>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="held">
          {sheetPeriod === null ? (
            <Paper withBorder p="xl" radius="md" bg="gray.0" ta="center">
              <Text c="dimmed" size="lg" fw={500}>
                Выберите период не длиннее {ISSUE_SHEET_MAX_DAYS} дней
              </Text>
            </Paper>
          ) : isSheetLoading ? (
            <Text p="md" c="dimmed" ta="center">
              Загрузка данных...
            </Text>
          ) : (
            <HeldCostumesTab
              rows={heldRows}
              isMobile={!!isMobile}
              onOpenVisit={handleOpenVisitById}
            />
          )}
        </Tabs.Panel>
        <Tabs.Panel value="broadcast">
          <BroadcastTab
            date={
              filters.startDate && filters.startDate === filters.endDate
                ? filters.startDate
                : null
            }
          />
        </Tabs.Panel>
      </Tabs>
      <IssueModal
        opened={opened}
        onClose={handleCloseModal}
        visitId={selectedVisitId}
        isMobile={isMobile}
        data={visitDetails}
        isLoading={isVisitLoading}
        isError={isVisitError}
      />
    </Stack>
  );
}
