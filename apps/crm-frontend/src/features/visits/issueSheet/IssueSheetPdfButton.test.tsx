import type { IssueSheetResponseDto } from "@costumes/shared";
import { MantineProvider } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IssueSheetPdfButton } from "./IssueSheetPdfButton";

const pdf = vi.hoisted(() => ({
  download: vi.fn(() => Promise.resolve()),
  createPdf: vi.fn(),
  addVirtualFileSystem: vi.fn(),
}));

vi.mock("pdfmake/build/pdfmake", () => ({
  default: {
    createPdf: (doc: unknown) => {
      pdf.createPdf(doc);
      return { download: pdf.download };
    },
    addVirtualFileSystem: pdf.addVirtualFileSystem,
  },
}));
vi.mock("pdfmake/build/vfs_fonts", () => ({
  default: { "Roboto-Regular.ttf": "AAAA" },
}));

const sheet: IssueSheetResponseDto = {
  startDate: "2026-12-25",
  endDate: "2026-12-25",
  visits: [
    {
      visitId: 1,
      visitCode: "1648",
      client: { name: "Алия", phone: "+77071234567" },
      startDateTime: "2026-12-25",
      endDateTime: "2026-12-26",
      issueTimeFrom: "18:30",
      issueTimeTo: "19:30",
      returnTimeUntil: "18:00",
      notes: "",
      totalRentPrice: 5000,
      totalPrepayment: 1000,
      remainingToPay: 4000,
      orders: [],
    },
  ],
};

const renderButton = (value: IssueSheetResponseDto | undefined) =>
  render(
    <MantineProvider>
      <IssueSheetPdfButton sheet={value} />
    </MantineProvider>,
  );

describe("IssueSheetPdfButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("is disabled until the sheet is loaded and when there are no visits", () => {
    const { rerender } = renderButton(undefined);
    expect(screen.getByRole("button", { name: /PDF на сборку/ })).toBeDisabled();

    rerender(
      <MantineProvider>
        <IssueSheetPdfButton sheet={{ ...sheet, visits: [] }} />
      </MantineProvider>,
    );
    expect(screen.getByRole("button", { name: /PDF на сборку/ })).toBeDisabled();
  });

  it("loads pdfmake lazily and downloads the file named after the period", async () => {
    renderButton(sheet);
    expect(pdf.createPdf).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: /PDF на сборку/ }));

    await waitFor(() =>
      expect(pdf.download).toHaveBeenCalledWith("vydacha-2026-12-25.pdf"),
    );
    expect(pdf.addVirtualFileSystem).toHaveBeenCalledWith({
      "Roboto-Regular.ttf": "AAAA",
    });
    expect(JSON.stringify(pdf.createPdf.mock.calls[0][0])).toContain("#1648");
  });

  it("tells the employee when the PDF cannot be created", async () => {
    const show = vi.spyOn(notifications, "show");
    pdf.download.mockRejectedValueOnce(new Error("boom"));
    renderButton(sheet);

    await userEvent.click(screen.getByRole("button", { name: /PDF на сборку/ }));

    await waitFor(() =>
      expect(show).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Не удалось создать PDF" }),
      ),
    );
    expect(screen.getByRole("button", { name: /PDF на сборку/ })).toBeEnabled();
  });
});
