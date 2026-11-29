import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../../test/render";
import { API_URL, server } from "../../../../../test/server";
import { CostumePhotoPicker } from "./CostumePhotoPicker";
import { usePhotoUploadQueue } from "../hooks/usePhotoUploadQueue";

function Harness({ costumeId }: { costumeId: number | null }) {
  const queue = usePhotoUploadQueue(costumeId);
  return <CostumePhotoPicker queue={queue} />;
}

describe("CostumeCamera", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("explains the missing camera and keeps the gallery path available", async () => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    renderWithProviders(<Harness costumeId={null} />);

    await userEvent.click(screen.getByRole("button", { name: /Снять/ }));

    expect(await screen.findByText(/открыть CRM по HTTPS/)).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: /Из галереи/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /^Снять$/ })).not.toBeInTheDocument();
  });

  it("stops the camera stream when the modal is closed", async () => {
    const stop = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    renderWithProviders(<Harness costumeId={null} />);

    await userEvent.click(screen.getByRole("button", { name: /Снять/ }));
    await screen.findByLabelText("Видоискатель камеры");
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: "environment" }, audio: false });
    const dialog = screen.getByRole("dialog");
    await vi.waitFor(() =>
      expect(within(dialog).getByRole("button", { name: /^Снять$/ })).toBeEnabled(),
    );

    await userEvent.click(screen.getByRole("button", { name: "Готово" }));
    await vi.waitFor(() => expect(stop).toHaveBeenCalled());
  });
});

describe("photo upload through the API client", () => {
  it("sends a multipart form with both files and the dimensions", async () => {
    let contentType: string | null = null;
    let rawBody = "";
    server.use(
      http.post(`${API_URL}/costumes/9/photos`, async ({ request }) => {
        contentType = request.headers.get("content-type");
        // jsdom-овские File/Blob не разбирает undici, поэтому читаем сырое тело
        rawBody = await request.text();
        return HttpResponse.json(
          { id: 1, url: "http://img.test/a.jpg", thumbUrl: "http://img.test/t.jpg", width: 10, height: 8 },
          { status: 201 },
        );
      }),
    );
    const { costumePhotoService } = await import("../services/costumePhotos.service");

    await costumePhotoService.upload(9, {
      image: new Blob(["img"], { type: "image/jpeg" }),
      thumb: new Blob(["th"], { type: "image/jpeg" }),
      width: 10,
      height: 8,
    });

    expect(contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(rawBody).toContain('name="width"');
    expect(rawBody).toMatch(/name="image"; filename="image"/);
    expect(rawBody).toMatch(/name="thumb"; filename="thumb"/);
  });
});
