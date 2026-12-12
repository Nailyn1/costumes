import type {
  IssueSheetOrderDto,
  IssueSheetVisitDto,
} from "@costumes/shared";
import { describe, expect, it } from "vitest";
import {
  collectHeldCostumes,
  formatReturnDeadline,
  issueSheetPeriod,
} from "./heldCostumes";

type HeldBy = NonNullable<IssueSheetOrderDto["heldBy"]>;

const heldBy = (overrides: Partial<HeldBy> = {}): HeldBy => ({
  visitId: 50,
  visitCode: "5000",
  clientName: "Дана",
  clientPhone: "+77075555555",
  endDateTime: "2026-12-20",
  returnTimeUntil: "18:00",
  overdue: false,
  conflict: false,
  ...overrides,
});

const order = (
  orderId: number,
  held?: HeldBy,
): IssueSheetOrderDto => ({
  orderId,
  costumeId: orderId,
  inventoryCode: `C-${orderId}`,
  costumeName: "Эльза",
  childName: "Маша",
  rentPrice: 5000,
  prepaymentAmount: 1000,
  tagStatus: "written",
  parts: [],
  photoCount: 0,
  ...(held ? { heldBy: held } : {}),
});

const visit = (
  visitId: number,
  issueTimeFrom: string,
  orders: IssueSheetOrderDto[],
  startDateTime = "2026-12-20",
): IssueSheetVisitDto => ({
  visitId,
  visitCode: String(1000 + visitId),
  client: { name: "Алия", phone: "+77071234567" },
  startDateTime,
  endDateTime: startDateTime,
  issueTimeFrom,
  issueTimeTo: "19:00",
  returnTimeUntil: "19:00",
  notes: "",
  totalRentPrice: 0,
  totalPrepayment: 0,
  remainingToPay: 0,
  orders,
});

describe("collectHeldCostumes", () => {
  it("returns only orders that are held by another client", () => {
    const rows = collectHeldCostumes([
      visit(1, "10:00", [order(1), order(2, heldBy())]),
    ]);

    expect(rows.map((row) => row.order.orderId)).toEqual([2]);
    expect(rows[0].needed).toMatchObject({ visitId: 1, visitCode: "1001" });
  });

  it("puts overdue and conflicting rows first, then sorts by issue time", () => {
    const rows = collectHeldCostumes([
      visit(1, "09:00", [order(1, heldBy())]),
      visit(2, "18:00", [order(2, heldBy({ conflict: true }))]),
      visit(3, "12:00", [order(3, heldBy({ overdue: true }))]),
      visit(4, "10:00", [order(4, heldBy())]),
    ]);

    expect(rows.map((row) => row.order.orderId)).toEqual([3, 2, 1, 4]);
  });

  it("is empty when nothing is held", () => {
    expect(collectHeldCostumes([visit(1, "10:00", [order(1)])])).toEqual([]);
  });
});

describe("formatReturnDeadline", () => {
  it("formats date and time for the holder's return", () => {
    expect(formatReturnDeadline("2026-12-25", "18:00")).toBe("25.12 18:00");
  });
});

describe("issueSheetPeriod", () => {
  it.each([
    [{ startDate: "2026-12-20", endDate: "2026-12-20" }, true],
    [{ startDate: "2026-12-20", endDate: "2027-01-02" }, true],
    [{ startDate: "2026-12-20", endDate: "2027-01-03" }, false],
    [{ startDate: "2026-12-20", endDate: "2026-12-19" }, false],
    [{ startDate: "2026-12-20" }, false],
    [{}, false],
  ])("%j is valid: %s", (filters, valid) => {
    expect(issueSheetPeriod(filters) !== null).toBe(valid);
  });
});
