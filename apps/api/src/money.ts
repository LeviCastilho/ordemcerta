import type { ItemKind, Margin, Totals } from "./contracts";

/** Dinheiro em centavos e quantidade em centésimos: só número inteiro, do banco até a tela. */
export type PricedItem = {
  kind: ItemKind;
  quantityHundredths: number;
  unitPriceCents: number;
  discountCents: number;
};

/** Quantidade vezes valor. Meio centavo arredonda para cima. */
const multiply = (quantityHundredths: number, cents: number): number =>
  Math.floor((quantityHundredths * cents + 50) / 100);

export const grossOf = (item: Omit<PricedItem, "kind" | "discountCents">): number =>
  multiply(item.quantityHundredths, item.unitPriceCents);

export const totalOf = (item: Omit<PricedItem, "kind">): number =>
  grossOf(item) - item.discountCents;

const sum = <T>(items: T[], value: (item: T) => number): number =>
  items.reduce((total, item) => total + value(item), 0);

/** Peças e mão de obra já saem com o desconto de cada linha. */
export function totalsOf(items: PricedItem[]): Totals {
  const partsCents = sum(
    items.filter(({ kind }) => kind === "PART"),
    totalOf,
  );
  const laborCents = sum(
    items.filter(({ kind }) => kind === "LABOR"),
    totalOf,
  );
  return {
    partsCents,
    laborCents,
    discountCents: sum(items, ({ discountCents }) => discountCents),
    totalCents: partsCents + laborCents,
  };
}

export function marginOf(items: (PricedItem & { unitCostCents: number | null })[]): Margin {
  const costCents = sum(items, (item) =>
    multiply(item.quantityHundredths, item.unitCostCents ?? 0),
  );
  return {
    costCents,
    marginCents: totalsOf(items).totalCents - costCents,
    itemsWithoutCost: items.filter(({ unitCostCents }) => unitCostCents === null).length,
  };
}
