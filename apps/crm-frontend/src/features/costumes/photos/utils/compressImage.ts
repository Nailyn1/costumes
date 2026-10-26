export const IMAGE_MAX_SIDE = 1600;
export const THUMB_MAX_SIDE = 320;
const IMAGE_QUALITY = 0.82;
const THUMB_QUALITY = 0.7;

export interface CompressedPhoto {
  image: Blob;
  thumb: Blob;
  /** Размеры основного фото в пикселях. */
  width: number;
  height: number;
}

/** Вписывает размер в квадрат `maxSide` по длинной стороне, без увеличения. */
export function fitSize(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function drawScaled(source: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Не удалось подготовить фото: холст недоступен");
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

function toJpeg(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Не удалось сжать фото"))),
      "image/jpeg",
      quality,
    );
  });
}

/**
 * Сжимает снимок до основного фото (длинная сторона 1600 px) и превью (320 px).
 * Ориентация EXIF применяется при декодировании; исходник после вызова не нужен.
 */
export async function compressImage(source: ImageBitmapSource): Promise<CompressedPhoto> {
  const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
  let imageCanvas: HTMLCanvasElement | undefined;
  let thumbCanvas: HTMLCanvasElement | undefined;
  try {
    const size = fitSize(bitmap.width, bitmap.height, IMAGE_MAX_SIDE);
    imageCanvas = drawScaled(bitmap, size.width, size.height);
    const thumbSize = fitSize(size.width, size.height, THUMB_MAX_SIDE);
    // превью берём с уже уменьшенного холста: так мельче алиасинг
    thumbCanvas = drawScaled(imageCanvas, thumbSize.width, thumbSize.height);
    const [image, thumb] = await Promise.all([
      toJpeg(imageCanvas, IMAGE_QUALITY),
      toJpeg(thumbCanvas, THUMB_QUALITY),
    ]);
    return { image, thumb, width: size.width, height: size.height };
  } finally {
    bitmap.close();
    // снимок с камеры приходит как ImageBitmap — после сжатия он не нужен
    if (typeof ImageBitmap !== "undefined" && source instanceof ImageBitmap) source.close();
    // освобождаем память холстов сразу, не дожидаясь сборщика мусора
    for (const canvas of [imageCanvas, thumbCanvas]) {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  }
}
