import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test/render";
import { API_URL, server } from "../../test/server";
import { CostumesPage } from "./CostumesPage";

const page = {
  items: [
    {
      costumeId: 5,
      name: "Кавказский",
      inventoryCode: "C-0005",
      photoCount: 0,
      category: { id: 11, name: "Кавказские", parentId: 1, parentName: "Национальные" },
      gender: "girl",
      heightFrom: 104,
      heightTo: 116,
      sizeLabel: "Р32",
    },
  ],
  total: 1,
  page: 1,
  limit: 20,
  hasMore: false,
};

describe("CostumesPage", () => {
  let queries: URLSearchParams[];

  beforeEach(() => {
    queries = [];
    server.use(
      http.get(`${API_URL}/costume-categories`, () =>
        HttpResponse.json([
          { id: 1, name: "Национальные", sortOrder: 1, children: [{ id: 11, name: "Кавказские", sortOrder: 1 }] },
        ]),
      ),
      http.get(`${API_URL}/costumes/list`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return HttpResponse.json(page);
      }),
    );
  });

  const lastQuery = () => queries[queries.length - 1];

  it("shows the category, gender, height range and size on the costume card", async () => {
    renderWithProviders(<CostumesPage />);

    expect(await screen.findByText("Кавказский")).toBeInTheDocument();
    expect(screen.getByText("Кавказские · Д · 104–116 см · Р32")).toBeInTheDocument();
  });

  it("requests the list with gender and child height filters", async () => {
    renderWithProviders(<CostumesPage />);
    await screen.findByText("Кавказский");
    expect(lastQuery().has("gender")).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: "Мальчик" }));
    await waitFor(() => expect(lastQuery().get("gender")).toBe("boy"));

    await userEvent.type(screen.getByLabelText("Рост ребёнка, см"), "110");
    await waitFor(() => expect(lastQuery().get("height")).toBe("110"));
    expect(lastQuery().get("gender")).toBe("boy");
  });

  it("filters by category, including its subcategories", async () => {
    renderWithProviders(<CostumesPage />);
    await screen.findByText("Кавказский");

    await userEvent.click(screen.getByRole("combobox", { name: "Категория" }));
    await userEvent.click(await screen.findByText("Национальные"));

    await waitFor(() => expect(lastQuery().get("categoryId")).toBe("1"));
  });

  it("switches to the «without category» filter and drops the category", async () => {
    renderWithProviders(<CostumesPage />);
    await screen.findByText("Кавказский");

    await userEvent.click(screen.getByRole("combobox", { name: "Категория" }));
    await userEvent.click(await screen.findByText("Национальные"));
    await waitFor(() => expect(lastQuery().get("categoryId")).toBe("1"));

    await userEvent.click(screen.getByLabelText("Без категории"));

    await waitFor(() => expect(lastQuery().get("withoutCategory")).toBe("true"));
    expect(lastQuery().has("categoryId")).toBe(false);
  });

  it("opens the category manager", async () => {
    renderWithProviders(<CostumesPage />);

    await userEvent.click(await screen.findByRole("button", { name: /Категории/ }));

    expect(await screen.findByText("Категории костюмов")).toBeInTheDocument();
  });
});
