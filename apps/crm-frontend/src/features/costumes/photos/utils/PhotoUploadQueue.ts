import type { CompressedPhoto } from "./compressImage";

export type UploadStatus = "compressing" | "waiting" | "retrying" | "uploading" | "done" | "error";

export interface UploadItem {
  id: number;
  status: UploadStatus;
  /** Blob-URL превью (миниатюра); освобождается сразу после загрузки или удаления. */
  previewUrl?: string;
  error?: string;
  canRetry?: boolean;
}

export interface PhotoUploadQueueOptions {
  compress: (source: ImageBitmapSource) => Promise<CompressedPhoto>;
  upload: (costumeId: number, photo: CompressedPhoto) => Promise<unknown>;
  createPreviewUrl?: (thumb: Blob) => string;
  revokePreviewUrl?: (url: string) => void;
  /** Сетевая ошибка или 5xx — стоит повторить; 4xx (лимит, формат) повторять бессмысленно. */
  isRetryable?: (error: unknown) => boolean;
  concurrency?: number;
  maxAttempts?: number;
  retryDelayMs?: number;
  /** Вызывается после каждой успешной загрузки. */
  onUploaded?: (costumeId: number) => void;
}

interface Entry {
  item: UploadItem;
  photo?: CompressedPhoto;
  attempts: number;
  removed: boolean;
}

const defaultIsRetryable = (error: unknown) => {
  const status = (error as { status?: unknown } | null)?.status;
  const responseStatus = (error as { response?: { status?: unknown } } | null)?.response?.status;
  const code = typeof status === "number" ? status : responseStatus;
  return typeof code !== "number" || code >= 500;
};

/**
 * Очередь загрузки фото: сжатые кадры ждут в памяти, пока не появится `costumeId`,
 * затем уходят по `concurrency` штук; сетевые ошибки повторяются. После загрузки
 * кадр из памяти и его превью освобождаются.
 */
export class PhotoUploadQueue {
  private entries: Entry[] = [];
  private costumeId: number | null = null;
  private running = 0;
  private nextId = 1;
  private snapshot: UploadItem[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly concurrency: number;
  private readonly maxAttempts: number;
  private readonly retryDelayMs: number;
  private readonly isRetryable: (error: unknown) => boolean;
  private readonly createPreviewUrl: (thumb: Blob) => string;
  private readonly revokePreviewUrl: (url: string) => void;

  private readonly options: PhotoUploadQueueOptions;

  constructor(options: PhotoUploadQueueOptions) {
    this.options = options;
    this.concurrency = options.concurrency ?? 2;
    this.maxAttempts = options.maxAttempts ?? 3;
    this.retryDelayMs = options.retryDelayMs ?? 1000;
    this.isRetryable = options.isRetryable ?? defaultIsRetryable;
    this.createPreviewUrl = options.createPreviewUrl ?? ((blob) => URL.createObjectURL(blob));
    this.revokePreviewUrl = options.revokePreviewUrl ?? ((url) => URL.revokeObjectURL(url));
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getItems = () => this.snapshot;

  setCostumeId(costumeId: number | null) {
    this.costumeId = costumeId;
    this.pump();
  }

  /** Принимает исходный снимок; сжатие идёт в фоне. Возвращает id элемента очереди. */
  add(source: ImageBitmapSource): number {
    const entry: Entry = {
      item: { id: this.nextId++, status: "compressing" },
      attempts: 0,
      removed: false,
    };
    this.entries.push(entry);
    this.emit();
    void this.options.compress(source).then(
      (photo) => {
        if (entry.removed) return;
        entry.photo = photo;
        entry.item = {
          ...entry.item,
          status: "waiting",
          previewUrl: this.createPreviewUrl(photo.thumb),
        };
        this.emit();
        this.pump();
      },
      () => {
        if (entry.removed) return;
        entry.item = { ...entry.item, status: "error", error: "Не удалось подготовить фото. Снимите или выберите его заново.", canRetry: false };
        this.emit();
      },
    );
    return entry.item.id;
  }

  /** Убирает кадр из очереди (ещё не загруженный — отменяется). */
  remove(id: number) {
    const entry = this.entries.find((candidate) => candidate.item.id === id);
    if (!entry) return;
    this.dispose(entry);
    this.entries = this.entries.filter((candidate) => candidate !== entry);
    this.emit();
  }

  /** Повторяет кадры, не загрузившиеся после всех попыток. */
  retryFailed() {
    for (const entry of this.entries) {
      if (entry.item.status === "error" && entry.photo) {
        entry.attempts = 0;
        entry.item = { ...entry.item, status: "waiting", error: undefined, canRetry: undefined };
      }
    }
    this.emit();
    this.pump();
  }

  /** Забывает загруженные кадры (счётчик «↑ 2/5» обнуляется). */
  clearDone() {
    this.entries = this.entries.filter((entry) => entry.item.status !== "done");
    this.emit();
  }

  /**
   * Компонент ушёл. Если костюма нет, ждать нечего — освобождаем всё; если костюм есть,
   * кадры дозагружаются в фоне и сами освобождают память, а выгруженные забываем.
   */
  shutdown() {
    if (this.costumeId === null) this.destroy();
    else this.clearDone();
  }

  /** Освобождает всё, что держит память; загрузки в полёте дорабатывают без повторов. */
  destroy() {
    for (const entry of this.entries) this.dispose(entry);
    this.entries = [];
    this.emit();
  }

  private dispose(entry: Entry) {
    entry.removed = true;
    entry.photo = undefined;
    if (entry.item.previewUrl) {
      this.revokePreviewUrl(entry.item.previewUrl);
      entry.item = { ...entry.item, previewUrl: undefined };
    }
  }

  private emit() {
    this.snapshot = this.entries.map((entry) => entry.item);
    for (const listener of this.listeners) listener();
  }

  private pump() {
    if (this.costumeId === null) return;
    while (this.running < this.concurrency) {
      const entry = this.entries.find(
        (candidate) => candidate.item.status === "waiting" && candidate.photo && !candidate.removed,
      );
      if (!entry) return;
      void this.send(entry, this.costumeId);
    }
  }

  private async send(entry: Entry, costumeId: number) {
    const photo = entry.photo;
    if (!photo) return;
    this.running += 1;
    entry.attempts += 1;
    entry.item = { ...entry.item, status: "uploading" };
    this.emit();
    try {
      await this.options.upload(costumeId, photo);
      if (!entry.removed) {
        entry.photo = undefined;
        if (entry.item.previewUrl) this.revokePreviewUrl(entry.item.previewUrl);
        entry.item = { ...entry.item, status: "done", previewUrl: undefined };
      }
      this.options.onUploaded?.(costumeId);
    } catch (error) {
      if (!entry.removed) {
        const retry = entry.attempts < this.maxAttempts && this.isRetryable(error);
        entry.item = { ...entry.item, status: retry ? "retrying" : "error", error: "Фото не сохранено. Повторите загрузку.", canRetry: true };
        if (retry) {
          setTimeout(() => {
            if (entry.removed) return;
            entry.item = { ...entry.item, status: "waiting" };
            this.emit();
            this.pump();
          }, this.retryDelayMs);
        }
      }
    } finally {
      this.running -= 1;
      this.emit();
      this.pump();
    }
  }
}
