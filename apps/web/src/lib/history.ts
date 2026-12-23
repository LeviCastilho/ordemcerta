import type { HistoryEntry, HistoryItem } from "@ordemcerta/api/contracts";
import { formatMoney, formatQuantity, STATUS_NAME } from "@ordemcerta/api/format";

/** O que aconteceu, para vir logo depois do nome de quem fez. */
export function describeEntry({ action, details }: HistoryEntry): string {
  const { fromStatus, toStatus, fromMechanic, toMechanic, item, before, totalCents } = details;
  const quote =
    totalCents === undefined ? "o orçamento" : `o orçamento de ${formatMoney(totalCents)}`;
  switch (action) {
    case "CREATED":
      return "abriu a ordem";
    case "STATUS_CHANGED":
      return `mudou de “${STATUS_NAME[fromStatus!]}” para “${STATUS_NAME[toStatus!]}”`;
    case "MECHANIC_CHANGED":
      if (!toMechanic) return `tirou ${fromMechanic} da ordem`;
      return fromMechanic
        ? `passou a ordem de ${fromMechanic} para ${toMechanic}`
        : `passou a ordem para ${toMechanic}`;
    case "ITEM_ADDED":
      return `incluiu ${describeItem(item!)}`;
    case "ITEM_CHANGED":
      return `trocou ${describeItem(before!)} por ${describeItem(item!)}`;
    case "ITEM_REMOVED":
      return `tirou ${describeItem(item!)}`;
    case "COST_CHANGED":
      return `mudou o custo de ${item!.description}`;
    case "LINK_CREATED":
      return "gerou um link para o cliente";
    case "LINK_REVOKED":
      return "desativou o link do cliente";
    case "APPROVED":
      return `aprovou ${quote} pelo link`;
    case "REFUSED":
      return `recusou ${quote} pelo link`;
  }
}

/** "2 x Disco de freio a R$ 164,90". Na via do mecânico, a API não manda os valores. */
function describeItem(item: HistoryItem): string {
  const { quantityHundredths, description, unitPriceCents, discountCents } = item;
  let text = `${formatQuantity(quantityHundredths)} x ${description}`;
  if (unitPriceCents !== undefined) text += ` a ${formatMoney(unitPriceCents)}`;
  if (discountCents) text += ` com ${formatMoney(discountCents)} de desconto`;
  return text;
}
