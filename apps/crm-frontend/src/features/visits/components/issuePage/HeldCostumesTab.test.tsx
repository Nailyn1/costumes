import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { HeldCostumeRow } from "../../utils/heldCostumes";
import { HeldCostumesTab } from "./HeldCostumesTab";

const row = (overrides: Partial<HeldCostumeRow["heldBy"]> = {}): HeldCostumeRow => ({
  key: "7-70",
  order: {
    orderId: 70,
    costumeId: 5,
    inventoryCode: "C-0128",
    costumeName: "Эльза",
    childName: "Маша",
    rentPrice: 5000,
    prepaymentAmount: 1000,
    tagStatus: "written",
    parts: [],
    photoCount: 0,
  },
  heldBy: {
    visitId: 50,
    visitCode: "5000",
    clientName: "Дана",
    clientPhone: "+77075555555",
    endDateTime: "2026-12-20",
    returnTimeUntil: "20:00",
    overdue: false,
    conflict: false,
    ...overrides,
  },
  needed: {
    visitId: 7,
    visitCode: "1648",
    startDateTime: "2026-12-20",
    issueTimeFrom: "18:00",
    issueTimeTo: "19:00",
  },
});

const renderTab = (
  rows: HeldCostumeRow[],
  isMobile = false,
  onOpenVisit = vi.fn(),
) =>
  render(
    <MantineProvider>
      <HeldCostumesTab rows={rows} isMobile={isMobile} onOpenVisit={onOpenVisit} />
    </MantineProvider>,
  );

describe("HeldCostumesTab", () => {
  it("shows an empty state when every costume is in place", () => {
    renderTab([]);
    expect(screen.getByText("Все костюмы на месте")).toBeInTheDocument();
  });

  it("shows the costume, who holds it and when it must be returned", () => {
    renderTab([row()]);

    expect(screen.getByText("C-0128 · Эльза")).toBeInTheDocument();
    expect(screen.getByText("#1648")).toBeInTheDocument();
    expect(screen.getByText("Дана")).toBeInTheDocument();
    expect(screen.getByText("20.12 20:00")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "tel:+77075555555");
    expect(screen.queryByText("Просрочен")).not.toBeInTheDocument();
    expect(screen.queryByText("Вернут позже выдачи")).not.toBeInTheDocument();
  });

  it("marks overdue and late-return costumes with badges", () => {
    renderTab([row({ overdue: true, conflict: true })]);

    expect(screen.getByText("Просрочен")).toBeInTheDocument();
    expect(screen.getByText("Вернут позже выдачи")).toBeInTheDocument();
  });

  it("opens the visit that needs the costume from the table row", async () => {
    const onOpenVisit = vi.fn();
    renderTab([row()], false, onOpenVisit);

    await userEvent.click(screen.getByText("C-0128 · Эльза"));

    expect(onOpenVisit).toHaveBeenCalledWith(7);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("renders cards instead of a table on a phone", async () => {
    const onOpenVisit = vi.fn();
    renderTab([row()], true, onOpenVisit);

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    await userEvent.click(screen.getByText("C-0128 · Эльза"));
    expect(onOpenVisit).toHaveBeenCalledWith(7);
  });
});
