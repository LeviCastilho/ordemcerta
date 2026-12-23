import type { ItemKind, OrderItem, Totals } from "@ordemcerta/api/contracts";
import { formatMoney, formatQuantity } from "@ordemcerta/api/format";
import type { ReactNode } from "react";
import { KIND } from "../lib/labels";

type Item = Omit<OrderItem, "id"> & { id?: number };

const KINDS: ItemKind[] = ["PART", "LABOR"];
const headClass = "px-2 pt-1.5 pb-1 font-bold first:pl-3 last:pr-3";
/** No celular, texto e valores encostam nas bordas do papel, como o resto da folha. */
const cellClass = "py-2.5 pr-2 last:pr-0 sm:px-2 sm:first:pl-3 sm:last:pr-3";
const numberClass = `${cellClass} hidden whitespace-nowrap text-right sm:table-cell`;

/**
 * Tabela de itens da ordem, da página do cliente e da versão para impressão. As colunas
 * seguem o que a API mandou: sem valores para o mecânico e com custo só para o dono.
 * No celular, quantidade, unitário e desconto descem para baixo da descrição.
 */
export function ItemsTable<T extends Item>({
  items,
  actions,
}: {
  items: T[];
  actions?: (item: T) => ReactNode;
}) {
  const hasValues = items.some(({ unitPriceCents }) => unitPriceCents !== undefined);
  const hasCost = items.some(({ unitCostCents }) => unitCostCents !== undefined);
  const columns = 2 + (hasValues ? 3 : 0) + (hasCost ? 1 : 0) + (actions ? 1 : 0);

  return (
    <table className="w-full border-b border-rule">
      <thead className="max-sm:sr-only">
        <tr className="bg-print text-left text-sm text-white">
          <th scope="col" className={`${headClass} w-14 text-right`}>
            Qtd.
          </th>
          <th scope="col" className={headClass}>
            Descrição
          </th>
          {hasCost && (
            <th scope="col" className={`${headClass} text-right`}>
              Custo un.
            </th>
          )}
          {hasValues && (
            <>
              <th scope="col" className={`${headClass} text-right`}>
                Unitário
              </th>
              <th scope="col" className={`${headClass} text-right`}>
                Desconto
              </th>
              <th scope="col" className={`${headClass} text-right`}>
                Total
              </th>
            </>
          )}
          {actions && (
            <th scope="col" className={headClass}>
              <span className="sr-only">Ações</span>
            </th>
          )}
        </tr>
      </thead>
      {KINDS.filter((kind) => items.some((item) => item.kind === kind)).map((kind) => (
        <tbody key={kind}>
          <tr>
            <th className="hidden sm:table-cell" aria-hidden="true" />
            <th
              scope="rowgroup"
              colSpan={columns - 1}
              className="pt-3 pb-0.5 text-left text-sm text-print sm:px-2"
            >
              {KIND[kind]}
            </th>
          </tr>
          {items
            .filter((item) => item.kind === kind)
            .map((item, index) => (
              <tr key={item.id ?? index} className="border-t border-rule first-of-type:border-t-0">
                <td className={`${cellClass} text-right max-sm:hidden`}>
                  {formatQuantity(item.quantityHundredths)}
                </td>
                <td className={cellClass}>
                  <span className="wrap-anywhere">{item.description}</span>
                  <span className="block text-sm text-soft sm:hidden">{details(item)}</span>
                </td>
                {hasCost && (
                  <td className={numberClass}>
                    {item.unitCostCents === null ? (
                      <span className="text-soft">Sem custo</span>
                    ) : (
                      formatMoney(item.unitCostCents!)
                    )}
                  </td>
                )}
                {hasValues && (
                  <>
                    <td className={numberClass}>{formatMoney(item.unitPriceCents!)}</td>
                    <td className={numberClass}>
                      {item.discountCents! > 0 && `- ${formatMoney(item.discountCents!)}`}
                    </td>
                    <td className={`${cellClass} text-right font-bold whitespace-nowrap`}>
                      {formatMoney(item.totalCents!)}
                    </td>
                  </>
                )}
                {actions && <td className="w-0 py-1 whitespace-nowrap">{actions(item)}</td>}
              </tr>
            ))}
        </tbody>
      ))}
    </table>
  );
}

/** "2 x R$ 164,90, custo de R$ 98,00, desconto de R$ 25,00" */
function details(item: Item): string {
  const { quantityHundredths, unitPriceCents, discountCents, unitCostCents } = item;
  const quantity = formatQuantity(quantityHundredths);
  if (unitPriceCents === undefined) return `Quantidade: ${quantity}`;
  return [
    `${quantity} x ${formatMoney(unitPriceCents)}`,
    unitCostCents !== undefined &&
      unitCostCents !== null &&
      `custo de ${formatMoney(unitCostCents)}`,
    discountCents! > 0 && `desconto de ${formatMoney(discountCents!)}`,
  ]
    .filter(Boolean)
    .join(", ");
}

export function TotalsList({ totals }: { totals: Totals }) {
  return (
    <div className="ml-auto max-w-sm pt-3 sm:px-3">
      <dl>
        <TotalLine label="Peças" cents={totals.partsCents} />
        <TotalLine label="Mão de obra" cents={totals.laborCents} />
        <div className="mt-1.5 flex items-baseline justify-between gap-4 border-t-2 border-print pt-2">
          <dt className="text-lg font-extrabold text-print">Total</dt>
          <dd className="text-3xl leading-tight font-extrabold">
            {formatMoney(totals.totalCents)}
          </dd>
        </div>
      </dl>
      {totals.discountCents > 0 && (
        <p className="text-right text-sm text-soft">
          Já com {formatMoney(totals.discountCents)} de desconto.
        </p>
      )}
    </div>
  );
}

export function TotalLine({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="flex justify-between gap-4 py-0.5">
      <dt className="text-soft">{label}</dt>
      <dd>{formatMoney(cents)}</dd>
    </div>
  );
}
