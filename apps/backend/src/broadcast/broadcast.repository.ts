import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../prisma/generated/client';

const detailInclude = {
  recipients: {
    where: { deletedAt: null },
    orderBy: { sortOrder: 'asc' },
    include: { client: true, notification: true },
  },
} satisfies Prisma.BroadcastInclude;
export type BroadcastDetail = Prisma.BroadcastGetPayload<{
  include: typeof detailInclude;
}>;

@Injectable()
export class BroadcastRepository {
  private db: Prisma.TransactionClient;
  constructor(private readonly prisma: PrismaService) {
    this.db = prisma;
  }

  transaction<T>(
    work: (repository: BroadcastRepository) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        const repository = new BroadcastRepository(this.prisma);
        repository.db = tx;
        return work(repository);
      },
      { isolationLevel: 'Serializable' },
    );
  }

  find(id: number) {
    return this.db.broadcast.findFirst({
      where: { id, deletedAt: null },
      include: detailInclude,
    });
  }
  findForDate(date: Date) {
    return this.db.broadcast.findFirst({
      where: { date, deletedAt: null },
      orderBy: { id: 'desc' },
      include: detailInclude,
    });
  }
  running() {
    return this.db.broadcast.findMany({
      where: { status: 'running', deletedAt: null },
      select: { id: true },
    });
  }
  create(data: Prisma.BroadcastCreateInput) {
    return this.db.broadcast.create({ data });
  }
  update(
    where: Prisma.BroadcastWhereInput,
    data: Prisma.BroadcastUpdateManyMutationInput,
  ) {
    return this.db.broadcast.updateMany({ where, data });
  }
  createNotification(data: Prisma.NotificationUncheckedCreateInput) {
    return this.db.notification.create({ data });
  }
  createRecipient(data: Prisma.BroadcastRecipientUncheckedCreateInput) {
    return this.db.broadcastRecipient.create({ data });
  }
  updateRecipients(
    where: Prisma.BroadcastRecipientWhereInput,
    data: Prisma.BroadcastRecipientUpdateManyMutationInput,
  ) {
    return this.db.broadcastRecipient.updateMany({ where, data });
  }
  updateNotifications(
    where: Prisma.NotificationWhereInput,
    data: Prisma.NotificationUncheckedUpdateManyInput,
  ) {
    return this.db.notification.updateMany({ where, data });
  }
  history(clientIds: number[], date: Date) {
    return this.db.notification
      .findMany({
        where: {
          visit: {
            clientId: { in: clientIds },
            deletedAt: null,
            client: { deletedAt: null },
          },
        },
        orderBy: { id: 'desc' },
        select: {
          status: true,
          createdAt: true,
          type: true,
          broadcastRecipient: { select: { attemptStatus: true } },
          broadcast: { select: { date: true } },
          visit: {
            select: { clientId: true, client: { select: { updatedAt: true } } },
          },
        },
      })
      .then((rows) => ({ rows, date }));
  }
  visits(ids: number[], date?: Date) {
    return this.db.visit.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
        status: 'reserved',
        client: { deletedAt: null },
        ...(date
          ? {
              startDateTime: {
                gte: date,
                lt: new Date(date.getTime() + 86400000),
              },
            }
          : {}),
      },
      orderBy: [
        { startDateTime: 'asc' },
        { issueTimeFrom: 'asc' },
        { visitCode: 'asc' },
      ],
      include: {
        client: true,
        orders: {
          where: {
            deletedAt: null,
            status: 'reserved',
            child: { deletedAt: null },
            costume: { deletedAt: null },
          },
          include: { child: true, costume: true },
        },
      },
    });
  }
  visitCodes(ids: number[]) {
    return this.db.visit.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, visitCode: true },
    });
  }
}
