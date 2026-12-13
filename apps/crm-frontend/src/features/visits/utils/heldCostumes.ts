import type {
  IssueSheetHeldByDto,
  IssueSheetOrderDto,
  IssueSheetVisitDto,
} from "@costumes/shared";
import dayjs from "dayjs";

/** Самый длинный период, который отдаёт `GET /visits/issue-sheet`. */
export const ISSUE_SHEET_MAX_DAYS = 14;

/** Строка вкладки «Ещё в прокате»: нужный костюм и тот, кто держит его сейчас. */
export interface HeldCostumeRow {
  key: string;
  order: IssueSheetOrderDto;
  heldBy: IssueSheetHeldByDto;
  /** Визит, для которого костюм нужен. */
  needed: Pick<
    IssueSheetVisitDto,
    "visitId" | "visitCode" | "startDateTime" | "issueTimeFrom" | "issueTimeTo"
  >;
}

const severity = (row: HeldCostumeRow): number =>
  row.heldBy.overdue || row.heldBy.conflict ? 0 : 1;

/**
 * Костюмы визитов, которые пока у другого клиента. Сначала проблемные
 * (просрочен или вернут позже выдачи), затем по времени выдачи.
 */
export function collectHeldCostumes(
  visits: IssueSheetVisitDto[],
): HeldCostumeRow[] {
  const rows = visits.flatMap((visit) =>
    visit.orders.flatMap((order): HeldCostumeRow[] =>
      order.heldBy
        ? [
            {
              key: `${visit.visitId}-${order.orderId}`,
              order,
              heldBy: order.heldBy,
              needed: {
                visitId: visit.visitId,
                visitCode: visit.visitCode,
                startDateTime: visit.startDateTime,
                issueTimeFrom: visit.issueTimeFrom,
                issueTimeTo: visit.issueTimeTo,
              },
            },
          ]
        : [],
    ),
  );
  return rows.sort(
    (a, b) =>
      severity(a) - severity(b) ||
      a.needed.startDateTime.localeCompare(b.needed.startDateTime) ||
      a.needed.issueTimeFrom.localeCompare(b.needed.issueTimeFrom) ||
      a.needed.visitCode.localeCompare(b.needed.visitCode),
  );
}

/** «25.12 18:00» — когда держатель должен вернуть костюм. */
export function formatReturnDeadline(
  endDateTime: string,
  returnTimeUntil: string,
): string {
  return `${dayjs(endDateTime).format("DD.MM")} ${returnTimeUntil}`;
}

/** Период для запроса сборки: обе даты заданы и их не больше 14 дней. */
export function issueSheetPeriod(filters: {
  startDate?: string | undefined;
  endDate?: string | undefined;
}): { startDate: string; endDate: string } | null {
  const { startDate, endDate } = filters;
  if (!startDate || !endDate) return null;
  const days = dayjs(endDate).diff(dayjs(startDate), "day") + 1;
  if (days < 1 || days > ISSUE_SHEET_MAX_DAYS) return null;
  return { startDate, endDate };
}
