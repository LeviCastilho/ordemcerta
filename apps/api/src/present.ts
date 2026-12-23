import type {
  CustomerDecision,
  OrderDetail,
  OrderItem,
  OrderSummary,
  QuoteItem,
  Role,
  SessionUser,
  Vehicle,
} from "./contracts";
import type { Prisma } from "./db";
import { toHistory } from "./history";
import { marginOf, totalOf, totalsOf } from "./money";
import { isClosed, itemsUnlocked, nextStatuses } from "./status";
import { fromDateColumn } from "./time";

/**
 * O que sai da API para cada cargo. Cada campo é escolhido aqui, um por um: custo
 * só entra na resposta do dono e valor nunca entra na do mecânico.
 */

export const toVehicle = ({ id, plate, make, model, year, color }: Vehicle): Vehicle => ({
  id,
  plate,
  make,
  model,
  year,
  color,
});

const mechanicSelect = { select: { id: true, name: true } };

export const summaryInclude = {
  vehicle: { include: { customer: { select: { name: true } } } },
  mechanic: mechanicSelect,
  items: true,
} satisfies Prisma.ServiceOrderInclude;

type SummaryRow = Prisma.ServiceOrderGetPayload<{ include: typeof summaryInclude }>;

export const toSummary = (order: SummaryRow, role: Role): OrderSummary => ({
  id: order.id,
  status: order.status,
  createdAt: order.createdAt.toISOString(),
  vehicle: toVehicle(order.vehicle),
  customerName: order.vehicle.customer.name,
  mechanic: order.mechanic,
  decision: order.decision,
  ...(role !== "MECHANIC" && { totalCents: totalsOf(order.items).totalCents }),
});

export const detailInclude = {
  vehicle: { include: { customer: true } },
  mechanic: mechanicSelect,
  items: { orderBy: { id: "asc" } },
  photos: { orderBy: { id: "asc" } },
  links: {
    where: { revokedAt: null },
    include: { createdBy: { select: { name: true } } },
    orderBy: { id: "desc" },
    take: 1,
  },
  auditLogs: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
} satisfies Prisma.ServiceOrderInclude;

export type DetailRow = Prisma.ServiceOrderGetPayload<{ include: typeof detailInclude }>;
type ItemRow = DetailRow["items"][number];

export const toQuoteItem = (item: Omit<ItemRow, "id">): QuoteItem => ({
  kind: item.kind,
  description: item.description,
  quantityHundredths: item.quantityHundredths,
  unitPriceCents: item.unitPriceCents,
  discountCents: item.discountCents,
  totalCents: totalOf(item),
});

function toItem(item: ItemRow, role: Role): OrderItem {
  const { id, kind, description, quantityHundredths } = item;
  if (role === "MECHANIC") return { id, kind, description, quantityHundredths };
  return {
    id,
    ...toQuoteItem(item),
    ...(role === "OWNER" && { unitCostCents: item.unitCostCents }),
  };
}

export const toDecision = (order: {
  decision: "APPROVED" | "REFUSED" | null;
  decidedBy: string | null;
  decidedAt: Date | null;
}): CustomerDecision | null =>
  order.decision && {
    kind: order.decision,
    name: order.decidedBy!,
    at: order.decidedAt!.toISOString(),
  };

export function toDetail(order: DetailRow, user: SessionUser): OrderDetail {
  const { role } = user;
  const { customer } = order.vehicle;
  const closed = isClosed(order.status);
  const [link] = order.links;
  return {
    id: order.id,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    vehicle: toVehicle(order.vehicle),
    customer:
      role === "MECHANIC"
        ? { name: customer.name }
        : { id: customer.id, name: customer.name, phone: customer.phone },
    mechanic: order.mechanic,
    mileageKm: order.mileageKm,
    complaint: order.complaint,
    diagnosis: order.diagnosis,
    items: order.items.map((item) => toItem(item, role)),
    photos: order.photos.map((photo) => ({
      id: photo.id,
      category: photo.category,
      width: photo.width,
      height: photo.height,
      visibleToCustomer: photo.visibleToCustomer,
      canDelete: !closed && (role !== "MECHANIC" || photo.uploadedById === user.id),
    })),
    decision: toDecision(order),
    validUntil: order.validUntil && fromDateColumn(order.validUntil),
    history: toHistory(order.auditLogs, role),
    allowed: {
      statuses: nextStatuses(order.status, role),
      items: role !== "MECHANIC" && itemsUnlocked(order.status),
      changes: !closed,
    },
    ...(role !== "MECHANIC" && {
      totals: totalsOf(order.items),
      link: link
        ? { expiresAt: link.expiresAt.toISOString(), createdBy: link.createdBy.name }
        : null,
    }),
    ...(role === "OWNER" && { margin: marginOf(order.items) }),
  };
}
