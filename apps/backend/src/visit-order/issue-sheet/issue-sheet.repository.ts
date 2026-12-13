import { Injectable } from '@nestjs/common';
import { Prisma } from '../../prisma/generated/client';
import { PrismaService } from '../../prisma/prisma.service';

const reservedVisitInclude = {
  client: true,
  orders: {
    where: { deletedAt: null },
    include: { child: true, costume: true },
  },
} satisfies Prisma.VisitInclude;

const holderOrderInclude = {
  visit: { include: { client: true } },
} satisfies Prisma.OrderInclude;

export type IssueSheetVisitRow = Prisma.VisitGetPayload<{
  include: typeof reservedVisitInclude;
}>;

export type IssueSheetHolderRow = Prisma.OrderGetPayload<{
  include: typeof holderOrderInclude;
}>;

/** Доступ к данным «Сборки на выдачу»; бизнес-правил здесь нет. */
@Injectable()
export class IssueSheetRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Визиты `reserved` с датой начала в периоде (границы включительно,
   * время хранится как UTC «как есть») и их активные заказы.
   */
  findReservedVisits(
    from: Date,
    toInclusive: Date,
  ): Promise<IssueSheetVisitRow[]> {
    return this.prisma.visit.findMany({
      where: {
        status: 'reserved',
        deletedAt: null,
        startDateTime: { gte: from, lte: toInclusive },
      },
      include: reservedVisitInclude,
    });
  }

  /**
   * Активные выданные заказы (`issued`) этих костюмов из других визитов:
   * кто держит костюм сейчас. Возвращённые, удалённые и заказы удалённых
   * визитов не учитываются.
   */
  findIssuedHolders(
    costumeIds: number[],
    excludeVisitIds: number[],
  ): Promise<IssueSheetHolderRow[]> {
    if (costumeIds.length === 0) return Promise.resolve([]);
    return this.prisma.order.findMany({
      where: {
        costumeId: { in: costumeIds },
        status: 'issued',
        deletedAt: null,
        visitId: { notIn: excludeVisitIds },
        visit: { deletedAt: null },
      },
      include: holderOrderInclude,
    });
  }
}
