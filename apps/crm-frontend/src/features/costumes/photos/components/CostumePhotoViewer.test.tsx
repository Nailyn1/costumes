import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../../test/render";
import { API_URL, server } from "../../../../../test/server";
import { CostumePhotoViewer } from "./CostumePhotoViewer";
import { CostumePhotosModalButton } from "./CostumePhotosModalButton";

const photos = [1, 2].map((id) => ({ id, url: `http://img.test/${id}.jpg`, thumbUrl: `http://img.test/${id}-thumb.jpg`, width: 800, height: 1200 }));

describe("shared costume photo viewer", () => {
  it("switches photos with buttons, keyboard and swipes, and resets on reopening", async () => {
    const props = { photos, opened: true, onClose: vi.fn() };
    const view = renderWithProviders(<CostumePhotoViewer {...props} />);
    expect(screen.getByRole("img")).toHaveAttribute("src", photos[0].url);
    await userEvent.click(screen.getByRole("button", { name: "Следующее фото" }));
    expect(screen.getByRole("img")).toHaveAttribute("src", photos[1].url);
    fireEvent.keyDown(screen.getByLabelText("Просмотр фотографий"), { key: "ArrowLeft" });
    expect(screen.getByRole("img")).toHaveAttribute("src", photos[0].url);
    fireEvent.touchStart(screen.getByLabelText("Просмотр фотографий"), { touches: [{ clientX: 200, clientY: 100 }], changedTouches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchEnd(screen.getByLabelText("Просмотр фотографий"), { changedTouches: [{ clientX: 80, clientY: 105 }] });
    expect(screen.getByRole("img")).toHaveAttribute("src", photos[1].url);
    view.rerender(<CostumePhotoViewer {...props} opened={false} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    view.rerender(<CostumePhotoViewer {...props} />);
    expect(screen.getByRole("img")).toHaveAttribute("src", photos[0].url);
  });

  it("supports a selected photo and retries image failures", async () => {
    renderWithProviders(<CostumePhotoViewer photos={photos} initialIndex={1} opened onClose={vi.fn()} />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByText("Не удалось открыть изображение")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Повторить загрузку изображения" }));
    expect(screen.getByRole("img")).toHaveAttribute("src", photos[1].url);
  });

  it("disables navigation for a single photo", () => {
    renderWithProviders(<CostumePhotoViewer photos={[photos[0]]} opened onClose={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Следующее фото" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Предыдущее фото" })).toBeDisabled();
  });

  it("loads on demand, retries failed metadata and updates the cached count", async () => {
    let fail = true;
    const requested = vi.fn();
    server.use(http.get(`${API_URL}/costumes/20/photos`, () => { requested(); return fail ? HttpResponse.json({ statusCode: 503, message: "Недоступно" }, { status: 503 }) : HttpResponse.json(photos); }));
    renderWithProviders(<CostumePhotosModalButton costumeId={20} costumeName="Эльза" photoCount={1} />);
    expect(requested).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Фото: Эльза" }));
    expect(await screen.findByText("Не удалось загрузить фото")).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByRole("img", { name: "Фото костюма" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Закрыть фото" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Фото: Эльза" })).toHaveTextContent("2"));
  });
});
