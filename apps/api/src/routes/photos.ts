import { Router, type RequestHandler, type Response } from "express";
import multer, { memoryStorage, MulterError } from "multer";
import { z } from "zod";
import type { PrismaClient } from "../db";
import { ApiError, notFound } from "../errors";
import * as orders from "../orders";
import {
  MAX_PHOTO_MB,
  MAX_PHOTOS_PER_UPLOAD,
  readPhoto,
  removePhotos,
  storePhoto,
  type PhotoSize,
} from "../photos";
import { requireOffice, visibleTo } from "../session";
import type { PhotoStorage } from "../storage";
import * as v from "../validation";

const category = z.enum(["BEFORE", "DURING", "AFTER"], "Escolha antes, durante ou depois.");
const uploadSchema = z.object({ category });
const photoSchema = z.object({ category, visibleToCustomer: z.boolean() });

const multipart = multer({
  // Em memória: nada do que foi enviado encosta no disco antes de virar uma foto de verdade.
  storage: memoryStorage(),
  limits: { fileSize: MAX_PHOTO_MB * 1024 * 1024, files: MAX_PHOTOS_PER_UPLOAD, fields: 5 },
}).array("photos");

const readUpload: RequestHandler = (req, res, next) =>
  multipart(req, res, (error: unknown) => {
    if (!(error instanceof MulterError)) return next(error);
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? `Cada foto pode ter até ${MAX_PHOTO_MB} MB.`
        : `Envie até ${MAX_PHOTOS_PER_UPLOAD} fotos por vez.`;
    next(new ApiError(422, "INVALID_PHOTO", message));
  });

export function readSize(value: unknown): PhotoSize {
  if (value !== "full" && value !== "thumb") throw notFound("Foto não encontrada.");
  return value;
}

/** Sempre WebP, com nome criado aqui. O navegador confere de novo se ainda pode ver. */
export async function sendPhoto(
  res: Response,
  storage: PhotoStorage,
  photo: { id: number; storageKey: string } | null,
  size: PhotoSize,
) {
  if (!photo) throw notFound("Foto não encontrada.");
  const data = await readPhoto(storage, photo.storageKey, size);
  res
    .set({
      "Content-Type": "image/webp",
      "Content-Disposition": `inline; filename="foto-${photo.id}.webp"`,
      "Cache-Control": "private, no-cache",
    })
    .send(data);
}

export function photoRoutes(prisma: PrismaClient, storage: PhotoStorage): Router {
  const router = Router();
  const orderId = (req: Parameters<RequestHandler>[0]) => v.readId(req, "Ordem não encontrada.");
  const photoId = (req: Parameters<RequestHandler>[0]) =>
    v.readId(req, "Foto não encontrada.", "photoId");

  router.get("/:id/photos/:photoId/:size", async (req, res) => {
    const photo = await prisma.serviceOrderPhoto.findFirst({
      where: { id: photoId(req), orderId: orderId(req), order: visibleTo(res.locals.user) },
    });
    await sendPhoto(res, storage, photo, readSize(req.params.size));
  });

  router.post(
    "/:id/photos",
    // Antes de ler o arquivo: quem não pode enviar não ocupa memória do servidor.
    async (req, res, next) => {
      await orders.assertCanAddPhotos(prisma, res.locals.user, orderId(req), 1);
      next();
    },
    readUpload,
    async (req, res) => {
      const { user } = res.locals;
      const files = req.files as Express.Multer.File[];
      const input = v.parse(uploadSchema, req.body);
      if (files.length === 0) {
        throw new ApiError(422, "INVALID_PHOTO", "Escolha pelo menos uma foto.");
      }
      await orders.assertCanAddPhotos(prisma, user, orderId(req), files.length);

      // Uma por vez: seis fotos grandes juntas ocupariam memória demais. Se qualquer
      // passo falhar, os arquivos já gravados são apagados.
      const stored = [];
      try {
        for (const { buffer } of files) stored.push(await storePhoto(storage, buffer));
        await orders.addPhotos(prisma, user, orderId(req), stored, input.category);
      } catch (error) {
        await removePhotos(storage, stored);
        throw error;
      }
      res.status(201).end();
    },
  );

  router.put("/:id/photos/:photoId", requireOffice, async (req, res) => {
    const input = v.parse(photoSchema, req.body);
    await orders.updatePhoto(prisma, res.locals.user, orderId(req), photoId(req), input);
    res.status(204).end();
  });

  router.delete("/:id/photos/:photoId", async (req, res) => {
    const { user } = res.locals;
    const photo = await orders.deletePhoto(prisma, user, orderId(req), photoId(req));
    await removePhotos(storage, [photo]);
    res.status(204).end();
  });

  return router;
}
