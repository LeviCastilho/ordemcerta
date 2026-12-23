import type { HistoryAction, HistoryDetails, HistoryEntry, HistoryItem, Role } from "./contracts";
import type { Prisma } from "./db";

/** Quem fez a alteração. Sem id quando foi o próprio cliente, pelo link. */
export type Actor = { id: number | null; name: string };

/** Registra a alteração. Use dentro da mesma transação, para uma nunca existir sem a outra. */
export function record(
  tx: Prisma.TransactionClient,
  actor: Actor,
  orderId: number,
  action: HistoryAction,
  details: HistoryDetails = {},
) {
  return tx.auditLog.create({
    data: { orderId, action, actorId: actor.id, actorName: actor.name, details },
  });
}

/** O que o histórico guarda de um item. O custo interno nunca entra. */
export const historyItem = (item: Required<HistoryItem>): Required<HistoryItem> => ({
  kind: item.kind,
  description: item.description,
  quantityHundredths: item.quantityHundredths,
  unitPriceCents: item.unitPriceCents,
  discountCents: item.discountCents,
});

const withoutValues = (item: HistoryItem | undefined): HistoryItem | undefined =>
  item && {
    kind: item.kind,
    description: item.description,
    quantityHundredths: item.quantityHundredths,
  };

/** O histórico que cada cargo pode ler: o mecânico sem valores, e mudança de custo só o dono. */
export function toHistory(logs: Prisma.AuditLogGetPayload<object>[], role: Role): HistoryEntry[] {
  return logs
    .filter(({ action }) => action !== "COST_CHANGED" || role === "OWNER")
    .map(({ id, action, actorId, actorName, createdAt, details: saved }) => {
      const details = saved as HistoryDetails;
      return {
        id,
        action,
        actor: actorName,
        byCustomer: actorId === null,
        createdAt: createdAt.toISOString(),
        details:
          role === "MECHANIC"
            ? {
                fromStatus: details.fromStatus,
                toStatus: details.toStatus,
                fromMechanic: details.fromMechanic,
                toMechanic: details.toMechanic,
                item: withoutValues(details.item),
                before: withoutValues(details.before),
              }
            : details,
      };
    });
}
