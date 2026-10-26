import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/render";
import { API_URL, server } from "../../../../test/server";
import { CostumeCategoriesModal } from "./CostumeCategoriesModal";

const tree = [
  {
    id: 1,
    name: "Национальные",
    sortOrder: 1,
    children: [
      { id: 11, name: "Кавказские", sortOrder: 1 },
      { id: 12, name: "Казахские", sortOrder: 2 },
    ],
  },
  { id: 2, name: "Сказочные", sortOrder: 2, children: [] },
];

describe("CostumeCategoriesModal", () => {
  let calls: { method: string; url: string; body?: unknown }[];

  beforeEach(() => {
    calls = [];
    server.use(
      http.get(`${API_URL}/costume-categories`, () => HttpResponse.json(tree)),
      http.post(`${API_URL}/costume-categories`, async ({ request }) => {
        const body = await request.json();
        calls.push({ method: "POST", url: "/costume-categories", body });
        return HttpResponse.json({ id: 30, name: "Новая", parentId: null, sortOrder: 3 }, { status: 201 });
      }),
      http.patch(`${API_URL}/costume-categories/:id`, async ({ request, params }) => {
        const body = await request.json();
        calls.push({ method: "PATCH", url: `/costume-categories/${params.id}`, body });
        return HttpResponse.json({ id: Number(params.id), name: "x", parentId: null, sortOrder: 1 });
      }),
    );
  });

  it("shows main categories with their subcategories", async () => {
    renderWithProviders(<CostumeCategoriesModal opened onClose={vi.fn()} />);

    expect(await screen.findByText("Национальные")).toBeInTheDocument();
    expect(screen.getByText("Кавказские")).toBeInTheDocument();
    expect(screen.getByText("Сказочные")).toBeInTheDocument();
  });

  it("adds a subcategory under the chosen main category", async () => {
    renderWithProviders(<CostumeCategoriesModal opened onClose={vi.fn()} />);

    await userEvent.click(await screen.findByRole("button", { name: "Добавить подкатегорию: Сказочные" }));
    await userEvent.type(screen.getByLabelText("Название подкатегории"), "Принцессы{Enter}");

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      method: "POST",
      url: "/costume-categories",
      body: { name: "Принцессы", parentId: 2 },
    });
  });

  it("renames a category", async () => {
    renderWithProviders(<CostumeCategoriesModal opened onClose={vi.fn()} />);

    await userEvent.click(await screen.findByRole("button", { name: "Переименовать: Сказочные" }));
    const input = screen.getByLabelText("Название категории");
    await userEvent.clear(input);
    await userEvent.type(input, "Сказки{Enter}");

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ method: "PATCH", url: "/costume-categories/2", body: { name: "Сказки" } });
  });

  it("swaps the sort order with the neighbour to move a category", async () => {
    renderWithProviders(<CostumeCategoriesModal opened onClose={vi.fn()} />);

    await userEvent.click(await screen.findByRole("button", { name: "Выше: Казахские" }));

    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls).toEqual(
      expect.arrayContaining([
        { method: "PATCH", url: "/costume-categories/12", body: { sortOrder: 1 } },
        { method: "PATCH", url: "/costume-categories/11", body: { sortOrder: 2 } },
      ]),
    );
  });

  it("asks for confirmation before deleting and sends the delete", async () => {
    let deleted = "";
    server.use(
      http.delete(`${API_URL}/costume-categories/:id`, ({ params }) => {
        deleted = String(params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithProviders(<CostumeCategoriesModal opened onClose={vi.fn()} />);

    await userEvent.click(await screen.findByRole("button", { name: "Удалить: Сказочные" }));
    expect(deleted).toBe("");
    await userEvent.click(await screen.findByRole("button", { name: "Удалить" }));

    await waitFor(() => expect(deleted).toBe("2"));
  });

  it("closes the confirmation when the server refuses (409) and keeps the category", async () => {
    server.use(
      http.delete(`${API_URL}/costume-categories/:id`, () =>
        HttpResponse.json(
          { statusCode: 409, message: "Нельзя удалить категорию, пока в ней есть подкатегории" },
          { status: 409 },
        ),
      ),
    );
    renderWithProviders(<CostumeCategoriesModal opened onClose={vi.fn()} />);

    await userEvent.click(await screen.findByRole("button", { name: "Удалить: Национальные" }));
    await userEvent.click(await screen.findByRole("button", { name: "Удалить" }));

    await waitFor(() => expect(screen.queryByText(/Её костюмы останутся/)).not.toBeInTheDocument());
    expect(screen.getByText("Национальные")).toBeInTheDocument();
  });
});
