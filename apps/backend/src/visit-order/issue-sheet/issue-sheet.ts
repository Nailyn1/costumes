import type {
  IssueSheetHeldByDto,
  IssueSheetOrderDto,
  IssueSheetVisitDto,
} from '@costumes/shared';
import { parseCostumeParts } from '../../common/utils/costume-parts';
import type { PhotoSummary } from '../../costume-photos/costume-photos.service';
import type {
  IssueSheetHolderRow,
  IssueSheetVisitRow,
} from './issue-sheet.repository';

const toDate = (value: Date): string => value.toISOString().split('T')[0];

/** Время «HH:mm» сравнивается как строка: формат фиксированный. */
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const byName = (a: string, b: string): number =>
  a.localeCompare(b, 'ru') || byText(a, b);

/**
 * Признаки держателя костюма относительно визита, которому костюм нужен.
 * `today` — местная дата «как есть» (YYYY-MM-DD), без конвертации поясов.
 */
export function holderFlags(
  holder: Pick<IssueSheetHeldByDto, 'endDateTime' | 'returnTimeUntil'>,
  visit: Pick<IssueSheetVisitDto, 'startDateTime' | 'issueTimeTo'>,
  today: string,
): Pick<IssueSheetHeldByDto, 'overdue' | 'conflict'> {
  const overdue = holder.endDateTime < today;
  const conflict =
    holder.endDateTime > visit.startDateTime ||
    (holder.endDateTime === visit.startDateTime &&
      holder.returnTimeUntil > visit.issueTimeTo);
  return { overdue, conflict };
}

/** Из нескольких держателей одного костюма берётся тот, кто вернёт позже всех. */
function pickLatestHolder(
  holders: IssueSheetHolderRow[],
): IssueSheetHolderRow | undefined {
  return holders.reduce<IssueSheetHolderRow | undefined>((latest, current) => {
    if (!latest) return current;
    const a = `${toDate(latest.visit.endDateTime)} ${latest.visit.returnTimeUntil}`;
    const b = `${toDate(current.visit.endDateTime)} ${current.visit.returnTimeUntil}`;
    return b > a ? current : latest;
  }, undefined);
}

export interface BuildIssueSheetInput {
  visits: IssueSheetVisitRow[];
  holders: IssueSheetHolderRow[];
  photoSummaries: Map<number, PhotoSummary>;
  today: string;
}

/**
 * Собирает список «Сборка на выдачу»: суммы, сортировка и признак
 * «костюм сейчас у другого клиента». Без обращений к БД.
 */
export function buildIssueSheet({
  visits,
  holders,
  photoSummaries,
  today,
}: BuildIssueSheetInput): IssueSheetVisitDto[] {
  const holdersByCostume = new Map<number, IssueSheetHolderRow[]>();
  for (const holder of holders) {
    const list = holdersByCostume.get(holder.costumeId) ?? [];
    list.push(holder);
    holdersByCostume.set(holder.costumeId, list);
  }

  const result = visits.map((visit): IssueSheetVisitDto => {
    const base = {
      visitId: visit.id,
      visitCode: visit.visitCode,
      startDateTime: toDate(visit.startDateTime),
      issueTimeTo: visit.issueTimeTo,
    };

    const orders = visit.orders
      .map((order): IssueSheetOrderDto => {
        const holder = pickLatestHolder(
          (holdersByCostume.get(order.costumeId) ?? []).filter(
            (candidate) => candidate.visitId !== visit.id,
          ),
        );
        const heldBy = holder && {
          visitId: holder.visit.id,
          visitCode: holder.visit.visitCode,
          clientName: holder.visit.client.name,
          clientPhone: holder.visit.client.phone,
          endDateTime: toDate(holder.visit.endDateTime),
          returnTimeUntil: holder.visit.returnTimeUntil,
        };

        return {
          orderId: order.id,
          costumeId: order.costumeId,
          inventoryCode: order.costume.inventoryCode,
          costumeName: order.costume.name,
          ...(order.costume.sizeLabel
            ? { sizeLabel: order.costume.sizeLabel }
            : {}),
          ...(order.costume.heightFrom !== null
            ? { heightFrom: order.costume.heightFrom }
            : {}),
          ...(order.costume.heightTo !== null
            ? { heightTo: order.costume.heightTo }
            : {}),
          childName: order.child.name,
          rentPrice: order.rentPrice,
          prepaymentAmount: order.prepaymentAmount,
          tagStatus: order.tagStatus,
          parts: parseCostumeParts(order.costume.parts),
          photoCount: 0,
          ...photoSummaries.get(order.costumeId),
          ...(heldBy
            ? { heldBy: { ...heldBy, ...holderFlags(heldBy, base, today) } }
            : {}),
        };
      })
      .sort(
        (a, b) =>
          byName(a.childName, b.childName) ||
          byText(a.inventoryCode, b.inventoryCode),
      );

    const totalRentPrice = orders.reduce((sum, o) => sum + o.rentPrice, 0);
    const totalPrepayment = orders.reduce(
      (sum, o) => sum + o.prepaymentAmount,
      0,
    );

    return {
      visitId: visit.id,
      visitCode: visit.visitCode,
      client: { name: visit.client.name, phone: visit.client.phone },
      startDateTime: base.startDateTime,
      endDateTime: toDate(visit.endDateTime),
      issueTimeFrom: visit.issueTimeFrom,
      issueTimeTo: visit.issueTimeTo,
      returnTimeUntil: visit.returnTimeUntil,
      notes: visit.notes ?? '',
      totalRentPrice,
      totalPrepayment,
      remainingToPay: totalRentPrice - totalPrepayment,
      orders,
    };
  });

  return result.sort(
    (a, b) =>
      byText(a.startDateTime, b.startDateTime) ||
      byText(a.issueTimeFrom, b.issueTimeFrom) ||
      byText(a.visitCode, b.visitCode),
  );
}
