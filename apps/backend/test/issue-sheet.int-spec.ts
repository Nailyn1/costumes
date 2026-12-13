import request from 'supertest';
import type {
  GetVisitForIssueDto,
  IssueSheetResponseDto,
} from '@costumes/shared';
import { TestApp, createTestApp } from './support/test-app';
import { authed, httpServer, login } from './support/http';

type VisitStatus = 'reserved' | 'issued' | 'completed' | 'cancelled';
type OrderStatus = 'reserved' | 'issued' | 'returned' | 'cancelled';

describe('issue sheet API (integration)', () => {
  let t: TestApp;
  let api: ReturnType<typeof authed>;
  let nextCode = 8100;
  let nextPhone = 77078881000;

  beforeAll(async () => {
    t = await createTestApp();
    api = authed(t.app, await login(t.app, t.user));
  });

  afterAll(async () => {
    await t.close();
  });

  async function createClient(label: string) {
    const client = await t.prisma.client.create({
      data: { name: `${label} client`, phone: `+${nextPhone++}` },
    });
    const child = await t.prisma.child.create({
      data: { clientId: client.id, name: `${label} child` },
    });
    return { client, child };
  }

  const createCostume = (name: string) =>
    t.prisma.costume.create({ data: { name } });

  async function createVisit(input: {
    clientId: number;
    date: string;
    endDate?: string;
    status?: VisitStatus;
    issueTimeFrom?: string;
    returnTimeUntil?: string;
    notes?: string;
    deleted?: boolean;
  }) {
    return t.prisma.visit.create({
      data: {
        visitCode: String(nextCode++),
        clientId: input.clientId,
        status: input.status ?? 'reserved',
        startDateTime: new Date(`${input.date}T00:00:00.000Z`),
        endDateTime: new Date(`${input.endDate ?? input.date}T00:00:00.000Z`),
        issueTimeFrom: input.issueTimeFrom ?? '10:00',
        issueTimeTo: '19:00',
        returnTimeUntil: input.returnTimeUntil ?? '19:00',
        notes: input.notes ?? null,
        deletedAt: input.deleted ? new Date() : null,
      },
    });
  }

  async function createOrder(input: {
    visit: { id: number; startDateTime: Date; endDateTime: Date };
    clientId: number;
    childId: number;
    costumeId: number;
    status?: OrderStatus;
    rentPrice?: number;
    prepaymentAmount?: number;
    deleted?: boolean;
  }) {
    return t.prisma.order.create({
      data: {
        visitId: input.visit.id,
        clientId: input.clientId,
        childId: input.childId,
        costumeId: input.costumeId,
        startDateTime: input.visit.startDateTime,
        endDateTime: input.visit.endDateTime,
        rentPrice: input.rentPrice ?? 5000,
        prepaymentAmount: input.prepaymentAmount ?? 1000,
        status: input.status ?? 'reserved',
        deletedAt: input.deleted ? new Date() : null,
      },
    });
  }

  /** Резерв «клиент + ребёнок + костюм + визит + заказ» на дату. */
  async function reserve(
    label: string,
    date: string,
    visitOverrides: Partial<Parameters<typeof createVisit>[0]> = {},
  ) {
    const { client, child } = await createClient(label);
    const costume = await createCostume(`${label} costume`);
    const visit = await createVisit({
      clientId: client.id,
      date,
      ...visitOverrides,
    });
    const order = await createOrder({
      visit,
      clientId: client.id,
      childId: child.id,
      costumeId: costume.id,
    });
    return { client, child, costume, visit, order };
  }

  const getSheet = async (startDate: string, endDate: string) =>
    (
      await api
        .get('/visits/issue-sheet')
        .query({ startDate, endDate })
        .expect(200)
    ).body as IssueSheetResponseDto;

  it('requires authentication', async () => {
    await request(httpServer(t.app))
      .get('/visits/issue-sheet')
      .query({ startDate: '2031-01-01', endDate: '2031-01-01' })
      .expect(401);
  });

  it('rejects missing, malformed, reversed and too long periods', async () => {
    await api.get('/visits/issue-sheet').expect(400);
    await api
      .get('/visits/issue-sheet')
      .query({ startDate: '2031-01-01' })
      .expect(400);
    await api
      .get('/visits/issue-sheet')
      .query({ startDate: 'вчера', endDate: '2031-01-01' })
      .expect(400);
    await api
      .get('/visits/issue-sheet')
      .query({ startDate: '2031-01-05', endDate: '2031-01-04' })
      .expect(400);

    const tooLong = await api
      .get('/visits/issue-sheet')
      .query({ startDate: '2031-01-01', endDate: '2031-01-15' })
      .expect(400);
    expect((tooLong.body as { message: string }).message).toContain('14');

    await api
      .get('/visits/issue-sheet')
      .query({ startDate: '2031-01-01', endDate: '2031-01-14' })
      .expect(200);
  });

  it('is not captured by the :visitId route', async () => {
    const body = await getSheet('2031-02-01', '2031-02-01');
    expect(body).toEqual({
      startDate: '2031-02-01',
      endDate: '2031-02-01',
      visits: [],
    });
  });

  it('returns only active reserved visits in the period, inclusive', async () => {
    const inFirst = await reserve('SheetFirstDay', '2031-03-01', {
      issueTimeFrom: '12:00',
    });
    const inLast = await reserve('SheetLastDay', '2031-03-03');
    const inMiddle = await reserve('SheetMiddle', '2031-03-02', {
      issueTimeFrom: '09:00',
    });
    await reserve('SheetBefore', '2031-02-28');
    await reserve('SheetAfter', '2031-03-04');
    await reserve('SheetIssued', '2031-03-02', { status: 'issued' });
    await reserve('SheetCompleted', '2031-03-02', { status: 'completed' });
    await reserve('SheetCancelled', '2031-03-02', { status: 'cancelled' });
    await reserve('SheetDeleted', '2031-03-02', { deleted: true });

    const body = await getSheet('2031-03-01', '2031-03-03');

    expect(body.visits.map((v) => v.visitId)).toEqual([
      inFirst.visit.id,
      inMiddle.visit.id,
      inLast.visit.id,
    ]);
  });

  it('omits deleted orders and keeps visit data', async () => {
    const { client, child, visit, costume } = await reserve(
      'SheetOrders',
      '2031-04-01',
      { notes: 'Забирает бабушка' },
    );
    const extraCostume = await createCostume('SheetOrders deleted costume');
    await createOrder({
      visit,
      clientId: client.id,
      childId: child.id,
      costumeId: extraCostume.id,
      deleted: true,
    });

    const [sheet] = (await getSheet('2031-04-01', '2031-04-01')).visits;

    expect(sheet).toMatchObject({
      visitId: visit.id,
      visitCode: visit.visitCode,
      client: { name: client.name, phone: client.phone },
      startDateTime: '2031-04-01',
      issueTimeFrom: '10:00',
      issueTimeTo: '19:00',
      returnTimeUntil: '19:00',
      notes: 'Забирает бабушка',
    });
    expect(sheet.orders).toHaveLength(1);
    expect(sheet.orders[0]).toMatchObject({
      costumeId: costume.id,
      inventoryCode: costume.inventoryCode,
      childName: child.name,
      photoCount: 0,
    });
  });

  it('matches the totals of the issue card', async () => {
    const { client, child, visit } = await reserve('SheetSums', '2031-05-01');
    const second = await createCostume('SheetSums second costume');
    await createOrder({
      visit,
      clientId: client.id,
      childId: child.id,
      costumeId: second.id,
      rentPrice: 3000,
      prepaymentAmount: 500,
    });

    const [sheet] = (await getSheet('2031-05-01', '2031-05-01')).visits;
    const card = (await api.get(`/visits/${visit.id}/for-issue`).expect(200))
      .body as GetVisitForIssueDto;

    expect(sheet).toMatchObject({
      totalRentPrice: card.totalRentPrice,
      totalPrepayment: card.totalPrepayment,
      remainingToPay: card.remainingToPay,
    });
    expect(sheet.remainingToPay).toBe(6500);
  });

  describe('heldBy', () => {
    async function holdCostume(
      costumeId: number,
      input: {
        label: string;
        date: string;
        endDate: string;
        returnTimeUntil?: string;
        orderStatus?: OrderStatus;
        orderDeleted?: boolean;
        visitDeleted?: boolean;
      },
    ) {
      const { client, child } = await createClient(input.label);
      const visit = await createVisit({
        clientId: client.id,
        date: input.date,
        endDate: input.endDate,
        status: 'issued',
        ...(input.returnTimeUntil
          ? { returnTimeUntil: input.returnTimeUntil }
          : {}),
        ...(input.visitDeleted ? { deleted: true } : {}),
      });
      await createOrder({
        visit,
        clientId: client.id,
        childId: child.id,
        costumeId,
        status: input.orderStatus ?? 'issued',
        ...(input.orderDeleted ? { deleted: true } : {}),
      });
      return { client, visit };
    }

    it('shows who holds the costume and flags a late return', async () => {
      const needed = await reserve('HeldNeeded', '2031-06-10');
      const holder = await holdCostume(needed.costume.id, {
        label: 'HeldHolder',
        date: '2031-06-08',
        endDate: '2031-06-10',
        returnTimeUntil: '20:00',
      });

      const [sheet] = (await getSheet('2031-06-10', '2031-06-10')).visits;

      expect(sheet.orders[0].heldBy).toEqual({
        visitId: holder.visit.id,
        visitCode: holder.visit.visitCode,
        clientName: holder.client.name,
        clientPhone: holder.client.phone,
        endDateTime: '2031-06-10',
        returnTimeUntil: '20:00',
        overdue: false,
        conflict: true,
      });
    });

    it('flags a holder whose return date has already passed', async () => {
      const needed = await reserve('HeldOverdue', '2031-06-11');
      await holdCostume(needed.costume.id, {
        label: 'HeldOverdueHolder',
        date: '2026-01-01',
        endDate: '2026-01-05',
      });

      const [sheet] = (await getSheet('2031-06-11', '2031-06-11')).visits;

      expect(sheet.orders[0].heldBy).toMatchObject({
        overdue: true,
        conflict: false,
      });
    });

    it.each([
      ['a returned order', { orderStatus: 'returned' as const }],
      ['a deleted order', { orderDeleted: true }],
      ['a deleted visit', { visitDeleted: true }],
    ])('is absent for %s', async (_name, holderOptions) => {
      const needed = await reserve('HeldAbsent', '2031-06-12');
      await holdCostume(needed.costume.id, {
        label: 'HeldAbsentHolder',
        date: '2031-06-10',
        endDate: '2031-06-12',
        ...holderOptions,
      });

      const [sheet] = (await getSheet('2031-06-12', '2031-06-12')).visits;

      expect(sheet.orders[0]).not.toHaveProperty('heldBy');
    });

    it('does not treat an issued order of the same visit as a holder', async () => {
      const needed = await reserve('HeldSame', '2031-06-13');
      await t.prisma.order.update({
        where: { id: needed.order.id },
        data: { status: 'issued' },
      });

      const [sheet] = (await getSheet('2031-06-13', '2031-06-13')).visits;

      expect(sheet.orders[0]).not.toHaveProperty('heldBy');
    });
  });
});
