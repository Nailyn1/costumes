import { afterEach, describe, expect, it, vi } from "vitest";
import { compressImage, fitSize } from "./compressImage";

describe("fitSize", () => {
  it("scales the long side down to the limit and keeps the ratio", () => {
    expect(fitSize(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  it("does not upscale small images", () => {
    expect(fitSize(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it("never returns a zero side", () => {
    expect(fitSize(10000, 1, 320)).toEqual({ width: 320, height: 1 });
  });
});

describe("compressImage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("produces a 1600 px photo and a 320 px thumb, and releases the bitmap and canvases", async () => {
    const close = vi.fn();
    const createImageBitmapMock = vi.fn().mockResolvedValue({ width: 4000, height: 3000, close });
    vi.stubGlobal("createImageBitmap", createImageBitmapMock);
    const drawn: { width: number; height: number }[] = [];
    const canvases: HTMLCanvasElement[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      canvases.push(this);
      return {
        drawImage: (_: unknown, __: number, ___: number, width: number, height: number) =>
          drawn.push({ width, height }),
      } as unknown as CanvasRenderingContext2D;
    });
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
      this: HTMLCanvasElement,
      callback: BlobCallback,
    ) {
      callback(new Blob([`${this.width}x${this.height}`], { type: "image/jpeg" }));
    });

    const result = await compressImage(new Blob(["raw"]));

    expect(createImageBitmapMock).toHaveBeenCalledWith(expect.anything(), {
      imageOrientation: "from-image",
    });
    expect(drawn).toEqual([
      { width: 1600, height: 1200 },
      { width: 320, height: 240 },
    ]);
    expect(result.width).toBe(1600);
    expect(result.height).toBe(1200);
    expect(await result.image.text()).toBe("1600x1200");
    expect(await result.thumb.text()).toBe("320x240");
    expect(close).toHaveBeenCalledOnce();
    expect(canvases.every((canvas) => canvas.width === 0)).toBe(true);
  });
});
