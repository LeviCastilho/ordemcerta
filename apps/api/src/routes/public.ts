import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { ApiErrorBody, PublicOrder } from "../contracts";
import type { PrismaClient } from "../db";
import { totalsOf } from "../money";
import { decideByLink, isQuoteExpired, openLink } from "../orders";
import { toDecision, toQuoteItem, toVehicle } from "../present";
import { readShop } from "../shop";
import type { PhotoStorage } from "../storage";
import * as v from "../validation";
import { fromDateColumn } from "../time";
import { readSize, sendPhoto } from "./photos";

const decisionSchema = z.object({
  decision: z.enum(["APPROVED", "REFUSED"]),
  name: v.text("o seu nome", 3, 80),
  quoteVersion: z.number().int(),
});

/** Requisições por minuto, por IP. */
export type PublicLimits = { page: number; photos: number };

const perMinute = (limit: number) =>
  rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: {
        code: "TOO_MANY_REQUESTS",
        message: "Muitas consultas seguidas. Espere um minuto e tente de novo.",
      },
    } satisfies ApiErrorBody,
  });

/**
 * O que o cliente alcança com o link, sem login. A única chave é o token: nenhuma
 * destas rotas aceita o número da ordem.
 */
export function publicRoutes(
  prisma: PrismaClient,
  storage: PhotoStorage,
  now: () => Date,
  limits: PublicLimits,
): Router {
  const router = Router();

  // As fotos têm limite próprio, senão abrir uma ordem com muitas gastaria o da página.
  router.get("/orders/:token/photos/:photoId/:size", perMinute(limits.photos), async (req, res) => {
    const orderId = await openLink(prisma, String(req.params.token), now());
    const photo = await prisma.serviceOrderPhoto.findFirst({
      where: {
        id: v.readId(req, "Foto não encontrada.", "photoId"),
        orderId,
        visibleToCustomer: true,
      },
    });
    await sendPhoto(res, storage, photo, readSize(req.params.size));
  });

  router.use(perMinute(limits.page));

  async function show(token: string): Promise<PublicOrder> {
    const orderId = await openLink(prisma, token, now());
    const [shop, demoAccounts, order] = await Promise.all([
      readShop(prisma),
      prisma.user.count({ where: { isDemo: true, active: true } }),
      prisma.serviceOrder.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          vehicle: true,
          items: { orderBy: [{ kind: "asc" }, { id: "asc" }] },
          photos: {
            where: { visibleToCustomer: true },
            select: { id: true, category: true, width: true, height: true },
            orderBy: { id: "asc" },
          },
        },
      }),
    ]);
    const { id: _id, ...vehicle } = toVehicle(order.vehicle);
    // Em rascunho, os itens ainda podem mudar: o cliente só vê o que a oficina enviou.
    const sent = order.status !== "DRAFT";
    return {
      number: order.id,
      shop,
      isDemo: demoAccounts > 0,
      status: order.status,
      vehicle,
      items: sent ? order.items.map(toQuoteItem) : [],
      totals: sent ? totalsOf(order.items) : null,
      validUntil: sent && order.validUntil ? fromDateColumn(order.validUntil) : null,
      quoteVersion: order.quoteVersion,
      canDecide: order.status === "AWAITING_APPROVAL",
      quoteExpired: isQuoteExpired(order, now()),
      decision: toDecision(order),
      photos: order.photos,
    };
  }

  router.get("/orders/:token", async (req, res) => {
    res.set("Cache-Control", "private, no-store").json(await show(req.params.token));
  });

  router.post("/orders/:token/decision", async (req, res) => {
    const input = v.parse(decisionSchema, req.body);
    await decideByLink(prisma, req.params.token, input, now());
    res.json(await show(req.params.token));
  });

  return router;
}
