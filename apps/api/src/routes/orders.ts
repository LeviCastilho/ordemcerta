import { Router, type Request } from "express";
import { z } from "zod";
import type { Mechanic, NewLink, OrderStatus, OrderSummary, Page } from "../contracts";
import type { Prisma, PrismaClient } from "../db";
import { notFound } from "../errors";
import { STATUS_NAME } from "../format";
import * as orders from "../orders";
import { detailInclude, summaryInclude, toDetail, toSummary } from "../present";
import { loadQuote } from "../quote";
import { renderQuote } from "../quote-pdf";
import { vehicleSearch } from "../search";
import { requireOffice, visibleTo } from "../session";
import { CLOSED_STATUSES } from "../status";
import * as v from "../validation";

const PAGE_SIZE = 20;

const status = z.enum(Object.keys(STATUS_NAME) as [OrderStatus, ...OrderStatus[]]);

const listSchema = z.object({
  /** OPEN junta tudo que ainda não foi entregue nem cancelado. */
  status: z.union([status, z.literal("OPEN")]).optional(),
  mechanicId: v.id.optional(),
  q: v.search,
  page: v.page,
});

const orderSchema = z.object({
  mileageKm: v.integer(0, 9_999_999),
  complaint: v.text("o que o cliente contou", 3, 1000),
  mechanicId: z.number().int().positive().nullable().default(null),
});
const diagnosis = v.optionalText(2000);
const newOrderSchema = orderSchema.extend({
  vehicleId: z.number("Escolha um veículo.").int().positive(),
  diagnosis,
});

const itemSchema = z.object({
  kind: z.enum(["PART", "LABOR"], "Escolha peça ou mão de obra."),
  description: v.text("a descrição", 2, 120),
  quantityHundredths: z
    .number("Informe a quantidade.")
    .int("Use até duas casas depois da vírgula.")
    .min(1, "A quantidade precisa ser maior que zero.")
    .max(99_999, "O máximo é 999,99."),
  unitPriceCents: v.cents,
  discountCents: v.cents.default(0),
});
const ownerItemSchema = itemSchema.extend({ unitCostCents: v.cents.nullable().optional() });

const linkSchema = z.object({ days: v.integer(1, 90) });
const toNewLink = ({ token, expiresAt }: { token: string; expiresAt: Date }): NewLink => ({
  token,
  expiresAt: expiresAt.toISOString(),
});

export function orderRoutes(prisma: PrismaClient, now: () => Date): Router {
  const router = Router();
  const orderId = (req: Request) => v.readId(req, "Ordem não encontrada.");
  const itemId = (req: Request) => v.readId(req, "Item não encontrado.", "itemId");

  router.get("/orders", async (req, res) => {
    const { user } = res.locals;
    const query = v.parse(listSchema, req.query);
    const where: Prisma.ServiceOrderWhereInput = {
      AND: [
        visibleTo(user),
        { mechanicId: query.mechanicId },
        query.status === "OPEN" ? { status: { notIn: CLOSED_STATUSES } } : { status: query.status },
        query.q
          ? {
              OR: [
                { vehicle: vehicleSearch(query.q, { phone: user.role !== "MECHANIC" }) },
                ...(/^\d{1,9}$/.test(query.q) ? [{ id: Number(query.q) }] : []),
              ],
            }
          : {},
      ],
    };
    const [total, rows] = await Promise.all([
      prisma.serviceOrder.count({ where }),
      prisma.serviceOrder.findMany({
        where,
        include: summaryInclude,
        orderBy: { id: "desc" },
        skip: (query.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ]);
    res.json({
      items: rows.map((row) => toSummary(row, user.role)),
      total,
      page: query.page,
      pageSize: PAGE_SIZE,
    } satisfies Page<OrderSummary>);
  });

  router.get("/orders/:id", async (req, res) => {
    const { user } = res.locals;
    const order = await prisma.serviceOrder.findFirst({
      where: { id: orderId(req), ...visibleTo(user) },
      include: detailInclude,
    });
    if (!order) throw notFound("Ordem não encontrada.");
    res.json(toDetail(order, user));
  });

  router.put("/orders/:id/status", async (req, res) => {
    const input = v.parse(z.object({ status }), req.body);
    await orders.changeStatus(prisma, res.locals.user, orderId(req), input.status, now());
    res.status(204).end();
  });

  router.put("/orders/:id/diagnosis", async (req, res) => {
    const input = v.parse(z.object({ diagnosis }), req.body);
    await orders.updateDiagnosis(prisma, res.locals.user, orderId(req), input.diagnosis);
    res.status(204).end();
  });

  // Daqui para baixo, só dono e atendente. É aqui que passam os valores.
  router.get("/mechanics", requireOffice, async (_req, res) => {
    const mechanics = await prisma.user.findMany({
      where: { role: "MECHANIC", active: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    res.json(mechanics satisfies Mechanic[]);
  });

  router.post("/orders", requireOffice, async (req, res) => {
    const input = v.parse(newOrderSchema, req.body);
    const id = await orders.createOrder(prisma, res.locals.user, input);
    res.status(201).json({ id });
  });

  router.put("/orders/:id", requireOffice, async (req, res) => {
    const input = v.parse(orderSchema, req.body);
    await orders.updateOrder(prisma, res.locals.user, orderId(req), input);
    res.status(204).end();
  });

  /** O campo de custo só existe para o dono. Vindo de outra pessoa, ele é descartado aqui. */
  const readItem = (role: string, body: unknown) =>
    v.parse(role === "OWNER" ? ownerItemSchema : itemSchema, body);

  router.post("/orders/:id/items", requireOffice, async (req, res) => {
    const { user } = res.locals;
    await orders.addItem(prisma, user, orderId(req), readItem(user.role, req.body));
    res.status(201).end();
  });

  router.put("/orders/:id/items/:itemId", requireOffice, async (req, res) => {
    const { user } = res.locals;
    const input = readItem(user.role, req.body);
    await orders.updateItem(prisma, user, orderId(req), itemId(req), input);
    res.status(204).end();
  });

  router.delete("/orders/:id/items/:itemId", requireOffice, async (req, res) => {
    await orders.removeItem(prisma, res.locals.user, orderId(req), itemId(req));
    res.status(204).end();
  });

  router.put("/orders/:id/validity", requireOffice, async (req, res) => {
    const { validUntil } = v.parse(z.object({ validUntil: v.date }), req.body);
    await orders.setValidity(prisma, res.locals.user, orderId(req), validUntil, now());
    res.status(204).end();
  });

  router.post("/orders/:id/approval-request", requireOffice, async (req, res) => {
    const input = v.parse(linkSchema.extend({ validUntil: v.date }), req.body);
    const link = await orders.requestApproval(prisma, res.locals.user, orderId(req), input, now());
    res.status(201).json(toNewLink(link));
  });

  router.post("/orders/:id/link", requireOffice, async (req, res) => {
    const { days } = v.parse(linkSchema, req.body);
    const link = await orders.createLink(prisma, res.locals.user, orderId(req), days, now());
    res.status(201).json(toNewLink(link));
  });

  router.delete("/orders/:id/link", requireOffice, async (req, res) => {
    await orders.revokeLink(prisma, res.locals.user, orderId(req), now());
    res.status(204).end();
  });

  router.get("/orders/:id/quote", requireOffice, async (req, res) => {
    res.json(await loadQuote(prisma, orderId(req), now()));
  });

  router.get("/orders/:id/quote.pdf", requireOffice, async (req, res) => {
    const quote = await loadQuote(prisma, orderId(req), now());
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="orcamento-${quote.number}.pdf"`,
      "Cache-Control": "private, no-store",
    });
    renderQuote(quote).pipe(res);
  });

  return router;
}
