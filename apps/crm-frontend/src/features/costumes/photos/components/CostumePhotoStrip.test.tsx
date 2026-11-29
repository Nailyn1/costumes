import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../../test/render";
import { API_URL, server } from "../../../../../test/server";
import { CostumePhotoStrip } from "./CostumePhotoStrip";

const photos = [1, 2, 3].map((id) => ({
  id,
  url: `http://img.test/full-${id}.jpg`,
  thumbUrl: `http://img.test/thumb-${id}.jpg`,
  width: 1600,
  height: 1200,
}));

describe("CostumePhotoStrip", () => {
  it("does not request photos when the costume has none and offers to add one", async () => {
    const onAdd = vi.fn();
    renderWithProviders(<CostumePhotoStrip costumeId={5} photoCount={0} onAdd={onAdd} />);

    await userEvent.click(screen.getByRole("button", { name: /Добавить фото/ }));
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it("shows a hint instead of the add button when adding is not offered", () => {
    renderWithProviders(<CostumePhotoStrip costumeId={5} photoCount={0} />);
    expect(screen.getByText("Фото нет")).toBeInTheDocument();
  });

  it("loads thumbs lazily and opens the full-size viewer only on tap", async () => {
    server.use(http.get(`${API_URL}/costumes/5/photos`, () => HttpResponse.json(photos)));
    renderWithProviders(<CostumePhotoStrip costumeId={5} photoCount={3} />);

    const first = await screen.findByRole("button", { name: "Фото 1" });
    expect(first.querySelector("img")).toHaveAttribute("loading", "lazy");
    expect(document.querySelector('img[src*="full-"]')).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Фото 2" }));
    expect(await screen.findByText("2 / 3")).toBeInTheDocument();
    expect(screen.getByAltText("Фото костюма")).toHaveAttribute("src", photos[1].url);

    await userEvent.click(screen.getByRole("button", { name: "Следующее фото" }));
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Следующее фото" }));
    expect(screen.getByText("1 / 3")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByAltText("Фото костюма")).not.toBeInTheDocument());
  });
});
