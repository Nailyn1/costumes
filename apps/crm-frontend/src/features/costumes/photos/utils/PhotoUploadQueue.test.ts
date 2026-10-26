import { describe, expect, it, vi } from "vitest";
import type { CompressedPhoto } from "./compressImage";
import { PhotoUploadQueue } from "./PhotoUploadQueue";

const photo = (): CompressedPhoto => ({
  image: new Blob(["i"]),
  thumb: new Blob(["t"]),
  width: 10,
  height: 10,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

interface Deferred {
  resolve: () => void;
  reject: (error: unknown) => void;
}

function createQueue(overrides: Partial<ConstructorParameters<typeof PhotoUploadQueue>[0]> = {}) {
  const pending: Deferred[] = [];
  const upload = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        pending.push({ resolve, reject });
      }),
  );
  const revoked: string[] = [];
  let counter = 0;
  const queue = new PhotoUploadQueue({
    compress: async () => photo(),
    upload,
    createPreviewUrl: () => `blob:${++counter}`,
    revokePreviewUrl: (url) => revoked.push(url),
    retryDelayMs: 0,
    ...overrides,
  });
  return { queue, upload, pending, revoked };
}

describe("PhotoUploadQueue", () => {
  it("keeps compressed frames in memory until the costume exists, then uploads them", async () => {
    const { queue, upload, pending } = createQueue();
    queue.add(new Blob(["a"]));
    queue.add(new Blob(["b"]));
    await flush();

    expect(upload).not.toHaveBeenCalled();
    expect(queue.getItems().map((item) => item.status)).toEqual(["waiting", "waiting"]);

    queue.setCostumeId(7);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenCalledWith(7, expect.objectContaining({ width: 10 }));
    pending.forEach((call) => call.resolve());
    await flush();
    expect(queue.getItems().map((item) => item.status)).toEqual(["done", "done"]);
  });

  it("uploads at most two frames at a time", async () => {
    const { queue, upload, pending } = createQueue();
    queue.setCostumeId(1);
    for (let i = 0; i < 5; i += 1) queue.add(new Blob([String(i)]));
    await flush();

    expect(upload).toHaveBeenCalledTimes(2);
    pending[0].resolve();
    await flush();
    expect(upload).toHaveBeenCalledTimes(3);
    expect(queue.getItems().filter((item) => item.status === "uploading")).toHaveLength(2);
  });

  it("retries a network failure and gives up after the attempt limit", async () => {
    const { queue, upload, pending } = createQueue({ maxAttempts: 2 });
    queue.setCostumeId(1);
    queue.add(new Blob(["a"]));
    await flush();
    pending[0].reject(new Error("Network Error"));
    await flush();
    await flush();
    expect(upload).toHaveBeenCalledTimes(2);

    pending[1].reject(new Error("Network Error"));
    await flush();
    await flush();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(queue.getItems()[0].status).toBe("error");

    queue.retryFailed();
    await flush();
    expect(upload).toHaveBeenCalledTimes(3);
  });

  it("does not retry a 4xx answer", async () => {
    const { queue, upload, pending } = createQueue();
    queue.setCostumeId(1);
    queue.add(new Blob(["a"]));
    await flush();
    pending[0].reject({ status: 409 });
    await flush();
    await flush();

    expect(upload).toHaveBeenCalledTimes(1);
    expect(queue.getItems()[0].status).toBe("error");
  });

  it("releases the preview url after upload and on removal", async () => {
    const { queue, pending, revoked } = createQueue();
    queue.add(new Blob(["a"]));
    queue.add(new Blob(["b"]));
    await flush();
    const [first, second] = queue.getItems();
    expect(first.previewUrl).toBe("blob:1");

    queue.remove(second.id);
    expect(revoked).toEqual(["blob:2"]);
    expect(queue.getItems()).toHaveLength(1);

    queue.setCostumeId(3);
    pending[0].resolve();
    await flush();
    expect(revoked).toEqual(["blob:2", "blob:1"]);
    expect(queue.getItems()[0].previewUrl).toBeUndefined();
  });

  it("reports uploaded frames and clears done ones", async () => {
    const onUploaded = vi.fn();
    const { queue, pending } = createQueue({ onUploaded });
    queue.setCostumeId(5);
    queue.add(new Blob(["a"]));
    await flush();
    pending[0].resolve();
    await flush();

    expect(onUploaded).toHaveBeenCalledWith(5);
    queue.clearDone();
    expect(queue.getItems()).toEqual([]);
  });

  it("marks a frame as failed when compression fails", async () => {
    const { queue, upload } = createQueue({ compress: () => Promise.reject(new Error("bad")) });
    queue.setCostumeId(1);
    queue.add(new Blob(["a"]));
    await flush();

    expect(queue.getItems()[0].status).toBe("error");
    expect(upload).not.toHaveBeenCalled();
  });

  it("keeps uploading in the background after shutdown when the costume exists", async () => {
    const { queue, upload, pending, revoked } = createQueue();
    queue.setCostumeId(4);
    queue.add(new Blob(["a"]));
    await flush();
    queue.shutdown();
    pending[0].resolve();
    await flush();

    expect(upload).toHaveBeenCalledTimes(1);
    expect(revoked).toEqual(["blob:1"]);
  });

  it("drops waiting frames on shutdown when the costume was never created", async () => {
    const { queue, revoked } = createQueue();
    queue.add(new Blob(["a"]));
    await flush();
    queue.shutdown();

    expect(revoked).toEqual(["blob:1"]);
    expect(queue.getItems()).toEqual([]);
  });

  it("releases everything on destroy", async () => {
    const { queue, revoked } = createQueue();
    queue.add(new Blob(["a"]));
    await flush();
    queue.destroy();

    expect(revoked).toEqual(["blob:1"]);
    expect(queue.getItems()).toEqual([]);
  });
});
