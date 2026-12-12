import type {
  IssueSheetOrderDto,
  IssueSheetResponseDto,
  IssueSheetVisitDto,
} from "@costumes/shared";
import { describe, expect, it } from "vitest";
import {
  buildIssueSheetPdf,
  formatMoney,
  issueSheetFileName,
  visitBlock,
} from "./buildIssueSheetPdf";

const NOW = new Date("2026-12-25T07:30:00");

const order = (
  orderId: number,
  overrides: Partial<IssueSheetOrderDto> = {},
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
  ...overrides,
});

const visit = (
  visitId: number,
  overrides: Partial<IssueSheetVisitDto> = {},
): IssueSheetVisitDto => ({
  visitId,
  visitCode: String(1000 + visitId),
  client: { name: "Алия", phone: "+77071234567" },
  startDateTime: "2026-12-25",
  endDateTime: "2026-12-26",
  issueTimeFrom: "18:30",
  issueTimeTo: "19:30",
  returnTimeUntil: "18:00",
  notes: "",
  totalRentPrice: 13000,
  totalPrepayment: 5000,
  remainingToPay: 8000,
  orders: [order(1)],
  ...overrides,
});

const sheet = (
  visits: IssueSheetVisitDto[],
  startDate = "2026-12-25",
  endDate = "2026-12-25",
): IssueSheetResponseDto => ({ startDate, endDate, visits });

const text = (value: unknown) => JSON.stringify(value);

describe("buildIssueSheetPdf", () => {
  it("builds an A4 portrait document with a title and a summary", () => {
    const doc = buildIssueSheetPdf(
      sheet([visit(1, { orders: [order(1), order(2)] })]),
      NOW,
    );

    expect(doc.pageSize).toBe("A4");
    expect(doc.pageOrientation).toBe("portrait");
    const content = text(doc.content);
    expect(content).toContain("Сборка на выдачу · 25.12.2026");
    expect(content).toContain("Визитов: 1 · Костюмов: 2");
    expect(content).toContain("Сформировано 25.12.2026 07:30");
  });

  it("puts each visit into its own unbreakable block, in the given order", () => {
    const doc = buildIssueSheetPdf(
      sheet([visit(1), visit(2), visit(3)]),
      NOW,
    );
    const blocks = (doc.content as object[]).filter(
      (node) => "unbreakable" in node,
    );

    expect(blocks).toHaveLength(3);
    expect(blocks.every((b) => (b as { unbreakable: boolean }).unbreakable)).toBe(
      true,
    );
    const content = text(doc.content);
    expect(content.indexOf("#1001")).toBeLessThan(content.indexOf("#1002"));
    expect(content.indexOf("#1002")).toBeLessThan(content.indexOf("#1003"));
  });

  it("shows code, issue window, client and phone, without payment totals", () => {
    const content = text(visitBlock(visit(1)));

    expect(content).toContain("#1001 · 18:30–19:30 · Алия · +7 (707) 123-45-67");
    expect(content).not.toContain("Итого");
    expect(content).not.toContain("Предоплата");
    expect(content).not.toContain("К доплате");
  });

  it("prints the visit notes only when they are not empty", () => {
    expect(text(visitBlock(visit(1)))).not.toContain("italics");
    const withNotes = text(
      visitBlock(visit(1, { notes: "Заберёт бабушка\nПозвонить заранее" })),
    );

    expect(withNotes).toContain("Заберёт бабушка\\nПозвонить заранее");
    expect(withNotes).toContain('"italics":true');
    expect(text(visitBlock(visit(1, { notes: "   " })))).not.toContain(
      "italics",
    );
  });

  it("describes a costume with size, child, price and parts", () => {
    const content = text(
      visitBlock(
        visit(1, {
          orders: [
            order(7, {
              sizeLabel: "M",
              parts: [
                { name: "Корона", qty: 1 },
                { name: "Перчатки", qty: 2 },
              ],
            }),
            order(8, { costumeName: "Анна", heightFrom: 110, heightTo: 120 }),
          ],
        }),
      ),
    );

    expect(content).toContain("C-7 · Эльза (M)");
    expect(content).toContain("Положить: Корона, Перчатки ×2");
    expect(content).toContain("C-8 · Анна (110–120 см)");
    expect(content).toContain("Маша");
    expect(content).toContain("5 000");
    expect(content).toContain('"type":"rect"');
  });

  it("warns when the costume is still with another client", () => {
    const heldBy = {
      visitId: 50,
      visitCode: "5000",
      clientName: "Дана",
      clientPhone: "+77075555555",
      endDateTime: "2026-12-25",
      returnTimeUntil: "18:00",
      overdue: false,
      conflict: true,
    };
    const held = text(
      visitBlock(visit(1, { orders: [order(1, { heldBy })] })),
    );
    const overdue = text(
      visitBlock(
        visit(1, { orders: [order(1, { heldBy: { ...heldBy, overdue: true } })] }),
      ),
    );

    expect(held).toContain("! у клиента до 25.12 18:00");
    expect(held).not.toContain("просрочен");
    expect(overdue).toContain("(просрочен)");
    expect(text(visitBlock(visit(1)))).not.toContain("у клиента до");
  });

  it("adds date subheadings only when the period is longer than a day", () => {
    const oneDay = text(buildIssueSheetPdf(sheet([visit(1)]), NOW).content);
    const days = text(
      buildIssueSheetPdf(
        sheet(
          [
            visit(1),
            visit(2, { startDateTime: "2026-12-25" }),
            visit(3, { startDateTime: "2026-12-26" }),
          ],
          "2026-12-25",
          "2026-12-26",
        ),
        NOW,
      ).content,
    );

    expect(oneDay.match(/25\.12\.2026/g)).toHaveLength(2);
    expect(days).toContain("25.12.2026 – 26.12.2026");
    expect(days.match(/"text":"25\.12\.2026"/g)).toHaveLength(1);
    expect(days.match(/"text":"26\.12\.2026"/g)).toHaveLength(1);
  });

  it("numbers the pages in the footer", () => {
    const doc = buildIssueSheetPdf(sheet([visit(1)]), NOW);
    const footer = (doc.footer as (page: number, count: number) => object)(
      2,
      5,
    );

    expect(text(footer)).toContain("2 / 5");
  });
});

describe("issueSheetFileName", () => {
  it("names a one-day sheet and a period", () => {
    expect(issueSheetFileName("2026-12-25", "2026-12-25")).toBe(
      "vydacha-2026-12-25.pdf",
    );
    expect(issueSheetFileName("2026-12-25", "2026-12-27")).toBe(
      "vydacha-2026-12-25_2026-12-27.pdf",
    );
  });
});

describe("formatMoney", () => {
  it.each([
    [0, "0"],
    [950, "950"],
    [13000, "13 000"],
    [1250000, "1 250 000"],
  ])("formats %i as %s", (value, expected) => {
    expect(formatMoney(value)).toBe(expected);
  });
});
