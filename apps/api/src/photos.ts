import { randomBytes } from "node:crypto";
import sharp, { type OutputInfo } from "sharp";
import { ApiError } from "./errors";
import type { PhotoStorage } from "./storage";

export const MAX_PHOTO_MB = 10;
export const MAX_PHOTOS_PER_UPLOAD = 6;
export const MAX_PHOTOS_PER_ORDER = 20;

/** 50 megapixels. Barra o arquivo pequeno que vira uma imagem gigante na memória. */
const MAX_PIXELS = 50_000_000;

export type PhotoSize = "full" | "thumb";
export type StoredPhoto = { storageKey: string; width: number; height: number };

/** Reconhece JPEG, PNG e WebP pelos primeiros bytes. Nome e tipo informados não contam. */
function isPhoto(data: Buffer): boolean {
  const starts = (hex: string, at = 0) =>
    data.subarray(at, at + hex.length / 2).toString("hex") === hex;
  const jpeg = starts("ffd8ff");
  const png = starts("89504e470d0a1a0a");
  const webp = starts("52494646") && starts("57454250", 8);
  return jpeg || png || webp;
}

const fileKey = (storageKey: string, size: PhotoSize) => `${storageKey}-${size}.webp`;

/**
 * Guarda a foto com nome aleatório, em dois tamanhos.
 *
 * A imagem é sempre redesenhada em WebP. O arquivo original é descartado, e com
 * ele vão qualquer código escondido no meio dos bytes e a localização do GPS.
 */
export async function storePhoto(storage: PhotoStorage, data: Buffer): Promise<StoredPhoto> {
  if (!isPhoto(data)) throw invalidPhoto();

  let full: { data: Buffer; info: OutputInfo };
  let thumb: Buffer;
  try {
    full = await sharp(data, { limitInputPixels: MAX_PIXELS })
      .rotate() // Usa a orientação que o celular gravou, antes de ela ser descartada.
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    thumb = await sharp(full.data)
      .resize(480, 480, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 74 })
      .toBuffer();
  } catch {
    throw invalidPhoto();
  }

  const storageKey = randomBytes(16).toString("hex");
  await Promise.all([
    storage.save(fileKey(storageKey, "full"), full.data),
    storage.save(fileKey(storageKey, "thumb"), thumb),
  ]);
  return { storageKey, width: full.info.width, height: full.info.height };
}

const invalidPhoto = () =>
  new ApiError(
    422,
    "INVALID_PHOTO",
    "Não foi possível abrir este arquivo como foto. Envie JPG, PNG ou WebP.",
  );

export const readPhoto = (storage: PhotoStorage, storageKey: string, size: PhotoSize) =>
  storage.read(fileKey(storageKey, size));

export async function removePhotos(storage: PhotoStorage, photos: { storageKey: string }[]) {
  await Promise.all(
    photos.flatMap(({ storageKey }) => [
      storage.remove(fileKey(storageKey, "full")),
      storage.remove(fileKey(storageKey, "thumb")),
    ]),
  );
}
