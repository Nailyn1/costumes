import { describe, expect, it } from "vitest";
import type { BroadcastCandidateDto } from "@costumes/shared";
import {
  filterBroadcastCandidates,
  mergeDefaultSelection,
} from "./broadcastDraft";

const row = (
  visitId: number,
  overrides: Partial<BroadcastCandidateDto> = {},
): BroadcastCandidateDto => ({
  visitId,
  visitCode: String(9100 + visitId),
  issueTimeFrom: "10:00",
  issueTimeTo: "19:00",
  client: { id: 1, name: "Алия", phone: "+77071234567" },
  children: ["Маша"],
  costumes: [{ costumeId: 1, inventoryCode: "C-0128", name: "Эльза" }],
  hasPreviousDelivery: true,
  noWhatsapp: false,
  alreadySent: false,
  hasHeldCostume: false,
  selectable: true,
  defaultSelected: true,
  ...overrides,
});

describe("broadcast selection", () => {
  it("keeps deliberate deselection after data refresh and defaults only new rows", () => {
    expect(mergeDefaultSelection([row(1), row(2)], { 1: false })).toEqual({
      1: false,
      2: true,
    });
  });
  it("clears stale or unavailable selections", () => {
    expect(
      mergeDefaultSelection([row(1, { selectable: false })], {
        1: true,
        2: true,
      }),
    ).toEqual({ 1: false });
  });
  it.each(["алия", "Маша", "C-0128", "Эльза", "7707123", "9101"])(
    "finds %s without changing selection",
    (search) => {
      const selected = { 1: true, 2: false };
      expect(
        filterBroadcastCandidates([row(1)], search, selected, true),
      ).toHaveLength(1);
      expect(selected).toEqual({ 1: true, 2: false });
    },
  );
  it("combines search with only-selected filtering", () => {
    expect(
      filterBroadcastCandidates(
        [row(1), row(2)],
        "алия",
        { 1: false, 2: true },
        true,
      ).map((item) => item.visitId),
    ).toEqual([2]);
  });
});
