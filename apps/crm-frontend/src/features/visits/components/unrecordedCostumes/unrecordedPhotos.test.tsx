import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../../test/render";
import { API_URL, server } from "../../../../../test/server";
import { CostumeMobileCard } from "./CostumeMobileCard";

const item = {
  orderId: 7,
  costumeId: 20,
  inventoryCode: "C-0020",
  costumeName: "Эльза",
  photoCount: 1,
  visitCode: "1234",
  childName: "Маша",
  clientPhone: "+77071234567",
  startDateTime: "2026-12-10",
  endDateTime: "2026-12-11",
  issueTimeFrom: "10:00",
  issueTimeTo: "19:00",
  returnTimeUntil: "18:00",
  rentPrice: 5000,
  prepaymentAmount: 1000,
  notes: "",
};

describe("unrecorded costumes: photos on demand", () => {
  it("loads photos only after the camera button is pressed", async () => {
    const requested = vi.fn();
    server.use(
      http.get(`${API_URL}/costumes/20/photos`, () => {
        requested();
        return HttpResponse.json([
          { id: 1, url: "http://img.test/f.jpg", thumbUrl: "http://img.test/t.jpg", width: 10, height: 10 },
        ]);
      }),
    );
    renderWithProviders(<CostumeMobileCard items={[item]} />);
    expect(requested).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Фото: Эльза" }));

    expect(await screen.findByRole("img", { name: "Фото костюма" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Фото 1" })).not.toBeInTheDocument();
    expect(requested).toHaveBeenCalledOnce();
  });

  it("says there are no photos and offers to take one", async () => {
    server.use(http.get(`${API_URL}/costumes/20/photos`, () => HttpResponse.json([])));
    renderWithProviders(<CostumeMobileCard items={[{ ...item, photoCount: 0 }]} />);

    await userEvent.click(screen.getByRole("button", { name: "Добавить фото: Эльза" }));

    expect(await screen.findByText("Фото пока нет")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Снять" })).toBeInTheDocument();
  });
});
