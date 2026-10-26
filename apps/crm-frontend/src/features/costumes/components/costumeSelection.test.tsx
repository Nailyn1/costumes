import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/render";
import { API_URL, server } from "../../../../test/server";
import type { SelectedCostumeData } from "../types/costumeTypes";
import { CostumeSearchAvailableField } from "./costumeSearchAvailableField";
import { SelectedCostumeCard } from "./selectedCostumeCard";

const tree = [
  { id: 1, name: "Национальные", sortOrder: 1, children: [{ id: 11, name: "Кавказские", sortOrder: 1 }] },
];

const costume: SelectedCostumeData = {
  costumeId: 5,
  name: "Кавказский",
  inventoryCode: "C-0005",
  category: { id: 11, name: "Кавказские", parentId: 1, parentName: "Национальные" },
  gender: "girl",
  heightFrom: 104,
  heightTo: 116,
  sizeLabel: "Р32",
  parts: [
    { name: "Головной убор", qty: 1 },
    { name: "Пояс", qty: 2 },
  ],
  photoCount: 2,
};

const photos = [1, 2].map((id) => ({
  id,
  url: `http://img.test/full-${id}.jpg`,
  thumbUrl: `http://img.test/thumb-${id}.jpg`,
  width: 1600,
  height: 1200,
}));

describe("CostumeSearchAvailableField", () => {
  let queries: URLSearchParams[];

  beforeEach(() => {
    queries = [];
    server.use(
      http.get(`${API_URL}/costume-categories`, () => HttpResponse.json(tree)),
      http.get(`${API_URL}/costumes/search-available`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return HttpResponse.json([{ ...costume, status: "available", coverThumbUrl: "http://img.test/cover.jpg" }]);
      }),
    );
  });

  const renderField = () =>
    renderWithProviders(
      <CostumeSearchAvailableField
        onSelect={vi.fn()}
        startDateTime="2026-12-10"
        endDateTime="2026-12-11"
        issueTimeFrom="10:00"
        returnTimeUntil="19:00"
      />,
    );

  it("passes the gender chip and category to the availability search", async () => {
    renderField();
    await userEvent.click(screen.getByRole("button", { name: "Девочка" }));
    await userEvent.click(screen.getByRole("combobox", { name: "Категория" }));
    await userEvent.click(await screen.findByText("Национальные › Кавказские"));
    await userEvent.type(screen.getAllByRole("combobox").at(-1) as HTMLElement, "Кав");

    await waitFor(() => expect(queries.length).toBeGreaterThan(0));
    const query = queries[queries.length - 1];
    expect(query.get("gender")).toBe("girl");
    expect(query.get("categoryId")).toBe("11");
    expect(query.get("q")).toBe("Кав");
  });

  it("shows the traits under each result", async () => {
    renderField();
    await userEvent.type(screen.getAllByRole("combobox").at(-1) as HTMLElement, "Кав");

    expect(await screen.findByText("Кавказские · Д · 104–116 см · Р32")).toBeInTheDocument();
  });

  it("searches without extra filters until a chip is pressed", async () => {
    renderField();
    await userEvent.type(screen.getAllByRole("combobox").at(-1) as HTMLElement, "Кав");

    await waitFor(() => expect(queries.length).toBeGreaterThan(0));
    expect(queries[0].has("gender")).toBe(false);
    expect(queries[0].has("categoryId")).toBe(false);
  });
});

describe("SelectedCostumeCard", () => {
  beforeEach(() => {
    server.use(
      http.get(`${API_URL}/costume-categories`, () => HttpResponse.json(tree)),
      http.get(`${API_URL}/costumes/5/photos`, () => HttpResponse.json(photos)),
    );
  });

  it("shows the cover, traits and parts of the selected costume", async () => {
    renderWithProviders(<SelectedCostumeCard costume={costume} onClearSelection={vi.fn()} onUpdate={vi.fn()} />);

    expect(screen.getByText("Кавказский")).toBeInTheDocument();
    expect(screen.getByText(/Кавказские · Д · 104–116 см · Р32/)).toBeInTheDocument();
    expect(screen.getByText("Состав: Головной убор · Пояс ×2")).toBeInTheDocument();
    await waitFor(() =>
      expect(document.querySelector('img[src="http://img.test/thumb-1.jpg"]')).not.toBeNull(),
    );
  });

  it("shows no traits line for a costume without catalog data", () => {
    renderWithProviders(
      <SelectedCostumeCard
        costume={{ costumeId: 5, name: "Старый", inventoryCode: "C-0005" }}
        onClearSelection={vi.fn()}
        onUpdate={vi.fn()}
      />,
    );

    expect(screen.queryByText(/Состав:/)).not.toBeInTheDocument();
  });

  it("opens photos and parts from the menu and saves changes", async () => {
    let patched: unknown;
    server.use(
      http.patch(`${API_URL}/costumes/5`, async ({ request }) => {
        patched = await request.json();
        return HttpResponse.json({ ...costume, sizeLabel: "Р34" });
      }),
    );
    const onUpdate = vi.fn();
    renderWithProviders(<SelectedCostumeCard costume={costume} onClearSelection={vi.fn()} onUpdate={onUpdate} />);

    await userEvent.click(screen.getByRole("button"));
    await userEvent.click(await screen.findByText("Фото и состав"));
    const dialog = await screen.findByRole("dialog");
    const size = within(dialog).getByLabelText("Размер с бирки");
    await userEvent.clear(size);
    await userEvent.type(size, "Р34");
    await userEvent.click(within(dialog).getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ sizeLabel: "Р34" })));
    expect(patched).toMatchObject({
      name: "Кавказский",
      categoryId: 11,
      gender: "girl",
      heightFrom: 104,
      heightTo: 116,
      sizeLabel: "Р34",
      parts: [
        { name: "Головной убор", qty: 1 },
        { name: "Пояс", qty: 2 },
      ],
    });
  });

  it("manages photos in the modal: reorder and delete", async () => {
    const calls: string[] = [];
    server.use(
      http.patch(`${API_URL}/costumes/5/photos/order`, async ({ request }) => {
        calls.push(`order ${JSON.stringify(await request.json())}`);
        return HttpResponse.json([photos[1], photos[0]]);
      }),
      http.delete(`${API_URL}/costumes/5/photos/:id`, ({ params }) => {
        calls.push(`delete ${params.id}`);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithProviders(<SelectedCostumeCard costume={costume} onClearSelection={vi.fn()} onUpdate={vi.fn()} />);

    await userEvent.click(screen.getByRole("button"));
    await userEvent.click(await screen.findByText("Фото и состав"));
    const dialog = await screen.findByRole("dialog");

    await userEvent.click(await within(dialog).findByRole("button", { name: "Фото 2: левее" }));
    await waitFor(() => expect(calls).toContain('order {"photoIds":[2,1]}'));

    await userEvent.click(await within(dialog).findByRole("button", { name: "Фото 2: удалить" }));
    await waitFor(() => expect(calls.some((call) => call.startsWith("delete"))).toBe(true));
  });
});
