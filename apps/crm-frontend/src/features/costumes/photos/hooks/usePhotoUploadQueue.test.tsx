import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestQueryClient, renderHookWithProviders, renderWithProviders } from "../../../../../test/render";
import { costumePhotoService } from "../services/costumePhotos.service";
import { usePhotoUploadQueue } from "./usePhotoUploadQueue";
import { CostumePhotoPicker } from "../components/CostumePhotoPicker";

vi.mock("../utils/compressImage", () => ({ compressImage: vi.fn(async () => ({ image: new Blob(["photo"], { type: "image/jpeg" }), thumb: new Blob(["thumb"], { type: "image/jpeg" }), width: 10, height: 8 })) }));

describe("persistent photo upload queue", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("shows failed uploads and retries in the main picker without opening the camera", async () => {
    vi.stubGlobal("URL", class extends URL { static createObjectURL = vi.fn(() => "blob:test"); static revokeObjectURL = vi.fn(); });
    const upload = vi.spyOn(costumePhotoService, "upload").mockRejectedValue({ status: 400 });
    function Harness() {
      const queue = usePhotoUploadQueue(20);
      return <><button onClick={() => queue.add([new Blob(["source"])])}>Тестовый кадр</button><CostumePhotoPicker queue={queue} /></>;
    }
    renderWithProviders(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Тестовый кадр" }));
    expect(await screen.findByText("Не сохранено: 1")).toBeInTheDocument();
    expect(screen.queryByText("Сохранено: 1")).not.toBeInTheDocument();
    upload.mockResolvedValue({ id: 1, url: "http://img.test/full.jpg", thumbUrl: "http://img.test/thumb.jpg", width: 10, height: 8 });
    await userEvent.click(screen.getByRole("button", { name: "Повторить загрузку (1)" }));
    expect(await screen.findByText("Сохранено: 1")).toBeInTheDocument();
    expect(screen.queryByText("Не сохранено: 1")).not.toBeInTheDocument();
  });

  it("keeps failed frames after unmount and retries without taking another photo", async () => {
    vi.stubGlobal("URL", class extends URL { static createObjectURL = vi.fn(() => "blob:test"); static revokeObjectURL = vi.fn(); });
    const upload = vi.spyOn(costumePhotoService, "upload").mockRejectedValue({ status: 400 });
    const client = createTestQueryClient();
    const invalidated = vi.spyOn(client, "invalidateQueries");
    const first = renderHookWithProviders(() => usePhotoUploadQueue(20), client);
    act(() => first.result.current.add([new Blob(["source"])]));
    await waitFor(() => expect(first.result.current.failed).toBe(1));
    expect(first.result.current.done).toBe(0);
    first.unmount();
    const reopened = renderHookWithProviders(() => usePhotoUploadQueue(20), client);
    expect(reopened.result.current.failed).toBe(1);
    upload.mockResolvedValue({ id: 1, url: "http://img.test/full.jpg", thumbUrl: "http://img.test/thumb.jpg", width: 10, height: 8 });
    act(() => reopened.result.current.retryFailed());
    await waitFor(() => expect(reopened.result.current.done).toBe(1));
    expect(reopened.result.current.failed).toBe(0);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(invalidated).toHaveBeenCalledWith({ queryKey: ["costumes"] });
    expect(invalidated).toHaveBeenCalledWith({ queryKey: ["visits"] });
    expect(invalidated).toHaveBeenCalledWith({ queryKey: ["visit"] });
  });

  it("keeps frames shot before creation available after the created costume is opened", async () => {
    vi.stubGlobal("URL", class extends URL { static createObjectURL = vi.fn(() => "blob:test"); static revokeObjectURL = vi.fn(); });
    vi.spyOn(costumePhotoService, "upload").mockRejectedValue({ status: 400 });
    const client = createTestQueryClient();
    const creating = renderHookWithProviders(() => usePhotoUploadQueue(null), client);
    act(() => creating.result.current.add([new Blob(["source"])]));
    await waitFor(() => expect(creating.result.current.items[0]?.status).toBe("waiting"));
    act(() => creating.result.current.start(21));
    creating.unmount();
    const reopened = renderHookWithProviders(() => usePhotoUploadQueue(21), client);
    await waitFor(() => expect(reopened.result.current.failed).toBe(1));
  });
});
