import type { Quote } from "./contracts";
import type { PrismaClient } from "./db";
import { conflict, notFound } from "./errors";
import { totalsOf } from "./money";
import { toDecision, toQuoteItem, toVehicle } from "./present";
import { readShop } from "./shop";
import { fromDateColumn, localDate } from "./time";

/** Junta tudo que sai no orçamento. O PDF e a versão para impressão usam estes dados. */
export async function loadQuote(prisma: PrismaClient, orderId: number, now: Date): Promise<Quote> {
  const [shop, order] = await Promise.all([
    readShop(prisma),
    prisma.serviceOrder.findUnique({
      where: { id: orderId },
      include: {
        vehicle: { include: { customer: true } },
        items: { orderBy: [{ kind: "asc" }, { id: "asc" }] },
      },
    }),
  ]);
  if (!order) throw notFound("Ordem não encontrada.");
  if (order.items.length === 0) {
    throw conflict("NO_ITEMS", "Adicione pelo menos um item para gerar o orçamento.");
  }
  const { customer } = order.vehicle;
  return {
    number: order.id,
    shop,
    date: localDate(now),
    validUntil: order.validUntil && fromDateColumn(order.validUntil),
    customer: { name: customer.name, phone: customer.phone },
    vehicle: toVehicle(order.vehicle),
    mileageKm: order.mileageKm,
    complaint: order.complaint,
    items: order.items.map(toQuoteItem),
    totals: totalsOf(order.items),
    decision: toDecision(order),
  };
}
