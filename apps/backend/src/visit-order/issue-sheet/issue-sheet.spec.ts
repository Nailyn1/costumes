import {
  makeChild,
  makeClient,
  makeCostume,
  makeOrder,
  makeVisit,
} from '../../test-utils';
import { buildIssueSheet, holderFlags } from './issue-sheet';
import type {
  IssueSheetHolderRow,
  IssueSheetVisitRow,
} from './issue-sheet.repository';

const TODAY = '2026-12-20';

interface VisitOrderSpec {
  orderId: number;
  costumeId: number;
  code: string;
  name?: string;
  child?: string;
  rentPrice?: number;
  prepaymentAmount?: number;
}

function visitRow(
  visit: Parameters<typeof makeVisit>[0],
  orders: VisitOrderSpec[],
): IssueSheetVisitRow {
  return {
    ...makeVisit(visit),
    client: makeClient({ name: 'Алия', phone: '+77071234567' }),
    orders: orders.map((spec) => ({
      ...makeOrder({
        id: spec.orderId,
        visitId: visit?.id ?? 1,
        costumeId: spec.costumeId,
        rentPrice: spec.rentPrice ?? 5000,
        prepaymentAmount: spec.prepaymentAmount ?? 1000,
      }),
      child: makeChild({ name: spec.child ?? 'Маша' }),
      costume: makeCostume({
        id: spec.costumeId,
        inventoryCode: spec.code,
        name: spec.name ?? 'Эльза',
        parts: [{ name: 'Корона', qty: 1 }],
      }),
    })),
  };
}

function holderRow(
  costumeId: number,
  visit: Parameters<typeof makeVisit>[0],
): IssueSheetHolderRow {
  return {
    ...makeOrder({ id: 900 + costumeId, costumeId, status: 'issued' }),
    visitId: visit?.id ?? 50,
    visit: {
      ...makeVisit({ status: 'issued', ...visit }),
      client: makeClient({ id: 8, name: 'Dana', phone: '+77075555555' }),
    },
  };
}

const build = (
  visits: IssueSheetVisitRow[],
  holders: IssueSheetHolderRow[] = [],
) =>
  buildIssueSheet({ visits, holders, photoSummaries: new Map(), today: TODAY });

describe('buildIssueSheet', () => {
  it('sorts visits by date, issue time and code', () => {
    const result = build([
      visitRow({ id: 1, visitCode: '3000', issueTimeFrom: '18:00' }, []),
      visitRow({ id: 2, visitCode: '2000', issueTimeFrom: '10:00' }, []),
      visitRow(
        { id: 3, visitCode: '1000', startDateTime: new Date('2026-12-21') },
        [],
      ),
      visitRow({ id: 4, visitCode: '1500', issueTimeFrom: '10:00' }, []),
    ]);

    expect(result.map((v) => v.visitCode)).toEqual([
      '1500',
      '2000',
      '3000',
      '1000',
    ]);
  });

  it('sorts orders by child name and then inventory code', () => {
    const [visit] = build([
      visitRow({ id: 1 }, [
        { orderId: 1, costumeId: 1, code: 'C-0002', child: 'Ясмин' },
        { orderId: 2, costumeId: 2, code: 'C-0009', child: 'Аня' },
        { orderId: 3, costumeId: 3, code: 'C-0001', child: 'Аня' },
      ]),
    ]);

    expect(visit.orders.map((o) => o.inventoryCode)).toEqual([
      'C-0001',
      'C-0009',
      'C-0002',
    ]);
  });

  it('sums rent, prepayment and remaining like the issue card', () => {
    const [visit] = build([
      visitRow({ id: 1 }, [
        {
          orderId: 1,
          costumeId: 1,
          code: 'C-1',
          rentPrice: 5000,
          prepaymentAmount: 1000,
        },
        {
          orderId: 2,
          costumeId: 2,
          code: 'C-2',
          rentPrice: 3000,
          prepaymentAmount: 500,
        },
      ]),
    ]);

    expect(visit).toMatchObject({
      totalRentPrice: 8000,
      totalPrepayment: 1500,
      remainingToPay: 6500,
    });
  });

  it('keeps a visit without orders with zero totals and empty notes', () => {
    const [visit] = build([visitRow({ id: 1 }, [])]);

    expect(visit).toMatchObject({
      orders: [],
      totalRentPrice: 0,
      totalPrepayment: 0,
      remainingToPay: 0,
      notes: '',
    });
  });

  it('exposes parts, notes and optional size fields', () => {
    const row = visitRow({ id: 1, notes: 'Придёт с бабушкой' }, [
      { orderId: 1, costumeId: 1, code: 'C-1' },
    ]);
    row.orders[0].costume.sizeLabel = 'M';
    row.orders[0].costume.heightFrom = 110;

    const [visit] = build([row]);

    expect(visit.notes).toBe('Придёт с бабушкой');
    expect(visit.orders[0]).toMatchObject({
      parts: [{ name: 'Корона', qty: 1 }],
      sizeLabel: 'M',
      heightFrom: 110,
    });
    expect(visit.orders[0]).not.toHaveProperty('heightTo');
  });

  it('merges photo summaries and defaults photoCount to 0', () => {
    const visits = [
      visitRow({ id: 1 }, [
        { orderId: 1, costumeId: 1, code: 'C-1' },
        { orderId: 2, costumeId: 2, code: 'C-2', child: 'Яна' },
      ]),
    ];
    const [visit] = buildIssueSheet({
      visits,
      holders: [],
      photoSummaries: new Map([[1, { coverThumbUrl: 'u', photoCount: 3 }]]),
      today: TODAY,
    });

    expect(visit.orders[0]).toMatchObject({
      coverThumbUrl: 'u',
      photoCount: 3,
    });
    expect(visit.orders[1]).toMatchObject({ photoCount: 0 });
  });

  describe('heldBy', () => {
    const needed = () =>
      visitRow(
        { id: 1, startDateTime: new Date('2026-12-20'), issueTimeTo: '19:00' },
        [{ orderId: 1, costumeId: 1, code: 'C-1' }],
      );

    it('is set when the costume is issued to another visit', () => {
      const [visit] = build(
        [needed()],
        [
          holderRow(1, {
            id: 50,
            visitCode: '5000',
            endDateTime: new Date('2026-12-20'),
            returnTimeUntil: '18:00',
          }),
        ],
      );

      expect(visit.orders[0].heldBy).toEqual({
        visitId: 50,
        visitCode: '5000',
        clientName: 'Dana',
        clientPhone: '+77075555555',
        endDateTime: '2026-12-20',
        returnTimeUntil: '18:00',
        overdue: false,
        conflict: false,
      });
    });

    it('is absent when nobody holds the costume', () => {
      const [visit] = build([needed()], [holderRow(2, { id: 50 })]);
      expect(visit.orders[0]).not.toHaveProperty('heldBy');
    });

    it('ignores a holder row from the same visit', () => {
      const [visit] = build([needed()], [holderRow(1, { id: 1 })]);
      expect(visit.orders[0]).not.toHaveProperty('heldBy');
    });

    it('picks the holder who returns the latest', () => {
      const [visit] = build(
        [needed()],
        [
          holderRow(1, {
            id: 50,
            endDateTime: new Date('2026-12-20'),
            returnTimeUntil: '10:00',
          }),
          holderRow(1, {
            id: 51,
            endDateTime: new Date('2026-12-22'),
            returnTimeUntil: '09:00',
          }),
        ],
      );
      expect(visit.orders[0].heldBy?.visitId).toBe(51);
    });
  });
});

describe('holderFlags', () => {
  const visit = { startDateTime: '2026-12-20', issueTimeTo: '19:00' };

  it.each([
    // endDateTime, returnTimeUntil, overdue, conflict
    ['2026-12-19', '23:00', true, false],
    ['2026-12-20', '18:59', false, false],
    ['2026-12-20', '19:00', false, false],
    ['2026-12-20', '19:01', false, true],
    ['2026-12-21', '08:00', false, true],
  ])(
    'holder returning %s %s: overdue=%s conflict=%s',
    (endDateTime, returnTimeUntil, overdue, conflict) => {
      expect(
        holderFlags({ endDateTime, returnTimeUntil }, visit, TODAY),
      ).toEqual({ overdue, conflict });
    },
  );

  it('is not overdue when the return date is today', () => {
    expect(
      holderFlags(
        { endDateTime: TODAY, returnTimeUntil: '10:00' },
        visit,
        TODAY,
      ).overdue,
    ).toBe(false);
  });
});
