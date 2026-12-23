import type { ItemKind, Margin, OrderDetail, OrderItem } from "@ordemcerta/api/contracts";
import { formatDate, formatQuantity, toLocal } from "@ordemcerta/api/format";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog, Dialog } from "../../components/Dialog";
import { ItemsTable, TotalLine, TotalsList } from "../../components/ItemsTable";
import { Button, Cell, FormError, IconButton, TextField } from "../../components/ui";
import { api, fieldErrors } from "../../lib/api";
import { moneyInput, numberOf, parseMoney, parseQuantity } from "../../lib/numbers";
import { useUser } from "../../lib/session";
import { onSubmit } from "../../lib/submit";
import { useSave } from "../../lib/use-save";

export function ItemsCell({ order }: { order: OrderDetail }) {
  const { role } = useUser();
  const { items, totals, margin, allowed } = order;
  const [editing, setEditing] = useState<OrderItem | "new" | null>(null);
  const [removing, setRemoving] = useState<OrderItem | null>(null);
  // Depois da aprovação, o dono ainda completa o custo, que o cliente não vê.
  const canEdit = allowed.items || (role === "OWNER" && allowed.changes);

  return (
    <Cell
      title="Itens"
      action={
        allowed.items && (
          <Button look="secondary" onClick={() => setEditing("new")}>
            <Plus className="size-5" aria-hidden="true" />
            Incluir item
          </Button>
        )
      }
    >
      {items.length === 0 ? (
        <p className="text-soft">
          {allowed.items
            ? "Inclua as peças e a mão de obra para montar o orçamento."
            : "Nenhum item nesta ordem."}
        </p>
      ) : (
        <ItemsTable
          items={items}
          actions={
            canEdit
              ? (item) => (
                  <div className="flex justify-end">
                    <IconButton
                      label={`${allowed.items ? "Editar" : "Informar custo de"} ${item.description}`}
                      onClick={() => setEditing(item)}
                    >
                      <Pencil className="size-5" aria-hidden="true" />
                    </IconButton>
                    {allowed.items && (
                      <IconButton
                        label={`Excluir ${item.description}`}
                        onClick={() => setRemoving(item)}
                      >
                        <Trash2 className="size-5" aria-hidden="true" />
                      </IconButton>
                    )}
                  </div>
                )
              : undefined
          }
        />
      )}
      {totals && items.length > 0 && (
        // A folga da direita é a largura dos botões, para o total ficar embaixo dos valores.
        <div
          className={`flex flex-wrap justify-between gap-x-8 gap-y-1 ${allowed.items ? "sm:pr-21" : canEdit ? "sm:pr-10" : ""}`}
        >
          {allowed.items && <Validity order={order} />}
          <div className="ml-auto w-full sm:w-80">
            <TotalsList totals={totals} />
            {margin && <MarginList margin={margin} />}
          </div>
        </div>
      )}
      {!allowed.items && allowed.changes && role !== "MECHANIC" && (
        <p className="mt-3 text-sm text-soft">
          O cliente aprovou estes itens. Para mudar, a ordem volta a aguardar aprovação.
        </p>
      )}

      {editing && (
        <ItemDialog
          orderId={order.id}
          item={editing === "new" ? undefined : editing}
          onlyCost={!allowed.items}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <RemoveItemDialog orderId={order.id} item={removing} onClose={() => setRemoving(null)} />
      )}
    </Cell>
  );
}

/** Só chega na resposta do dono. */
function MarginList({ margin }: { margin: Margin }) {
  const { costCents, marginCents, itemsWithoutCost } = margin;
  return (
    <div className="mt-3 border-t border-dashed border-edge pt-2 sm:mx-3">
      <dl>
        <TotalLine label="Custo interno" cents={costCents} />
        <TotalLine label="Margem" cents={marginCents} />
      </dl>
      {itemsWithoutCost > 0 && (
        <p className="text-sm text-soft">
          {itemsWithoutCost === 1 ? "1 item está" : `${itemsWithoutCost} itens estão`} sem custo,
          então a margem real é menor.
        </p>
      )}
    </div>
  );
}

/** Até quando os preços valem. Aparece só enquanto o cliente ainda pode responder. */
function Validity({ order }: { order: OrderDetail }) {
  const { id, validUntil } = order;
  const [editing, setEditing] = useState(false);
  const today = toLocal(new Date()).date;
  const save = useSave({
    send: (form: FormData) =>
      api(`/orders/${id}/validity`, {
        method: "PUT",
        body: { validUntil: form.get("validUntil") },
      }),
    done: "Validade salva",
    onDone: () => setEditing(false),
  });
  if (!validUntil) return null;

  const expired = validUntil < today;
  return (
    <div className="max-w-72 pt-3">
      <p className={expired ? "font-bold text-number" : "text-soft"}>
        {expired
          ? `Os preços venceram em ${formatDate(validUntil)}, e o cliente não consegue mais aprovar.`
          : `Preços válidos até ${formatDate(validUntil)}.`}
      </p>
      <Button look="quiet" className="-ml-1" onClick={() => setEditing(true)}>
        Mudar validade
      </Button>
      {editing && (
        <Dialog title="Mudar validade" onClose={() => setEditing(false)}>
          <form onSubmit={onSubmit(save.mutate)} className="grid gap-4" noValidate>
            <TextField
              label="Preços válidos até"
              name="validUntil"
              type="date"
              min={today}
              defaultValue={expired ? today : validUntil}
              error={fieldErrors(save.error).validUntil}
            />
            <FormError error={save.error} />
            <Button type="submit" busy={save.isPending} className="justify-self-end">
              Salvar validade
            </Button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

function ItemDialog({
  orderId,
  item,
  onlyCost,
  onClose,
}: {
  orderId: number;
  item?: OrderItem;
  onlyCost: boolean;
  onClose: () => void;
}) {
  const { role } = useUser();
  const save = useSave({
    send: (form: FormData) => {
      const customerSees = onlyCost
        ? {
            kind: item!.kind,
            description: item!.description,
            quantityHundredths: item!.quantityHundredths,
            unitPriceCents: item!.unitPriceCents,
            discountCents: item!.discountCents,
          }
        : {
            kind: form.get("kind"),
            description: form.get("description"),
            quantityHundredths: numberOf(form, "quantity", parseQuantity),
            unitPriceCents: numberOf(form, "unitPrice", parseMoney),
            discountCents: numberOf(form, "discount", parseMoney, 0),
          };
      return api(`/orders/${orderId}/items${item ? `/${item.id}` : ""}`, {
        method: item ? "PUT" : "POST",
        body: {
          ...customerSees,
          ...(role === "OWNER" && { unitCostCents: numberOf(form, "unitCost", parseMoney) }),
        },
      });
    },
    done: item ? "Item salvo" : "Item incluído",
    onDone: onClose,
  });
  const errors = fieldErrors(save.error);
  const title = onlyCost ? "Informar custo" : item ? "Editar item" : "Incluir item";

  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={onSubmit(save.mutate)} className="grid gap-4" noValidate>
        {onlyCost ? (
          <p className="text-lg">
            {formatQuantity(item!.quantityHundredths)} x {item!.description}
          </p>
        ) : (
          <>
            <KindChoice defaultValue={item?.kind ?? "PART"} />
            <TextField
              label="Descrição"
              name="description"
              autoComplete="off"
              defaultValue={item?.description}
              error={errors.description}
            />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <TextField
                label="Quantidade"
                name="quantity"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={item ? formatQuantity(item.quantityHundredths) : "1"}
                error={errors.quantityHundredths}
              />
              <TextField
                label="Valor unitário"
                name="unitPrice"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                defaultValue={moneyInput(item?.unitPriceCents)}
                error={errors.unitPriceCents}
              />
              <TextField
                label="Desconto"
                name="discount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                defaultValue={item?.discountCents ? moneyInput(item.discountCents) : ""}
                hint="No total do item"
                error={errors.discountCents}
              />
            </div>
          </>
        )}
        {role === "OWNER" && (
          <TextField
            label="Custo interno por unidade"
            name="unitCost"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            defaultValue={moneyInput(item?.unitCostCents)}
            hint="Opcional. Só o dono vê."
            error={errors.unitCostCents}
          />
        )}
        <FormError error={save.error} />
        <Button type="submit" busy={save.isPending} className="justify-self-end">
          Salvar item
        </Button>
      </form>
    </Dialog>
  );
}

function KindChoice({ defaultValue }: { defaultValue: ItemKind }) {
  const options: [ItemKind, string][] = [
    ["PART", "Peça"],
    ["LABOR", "Mão de obra"],
  ];
  return (
    <fieldset className="grid grid-cols-2 gap-3">
      <legend className="sr-only">Tipo do item</legend>
      {options.map(([value, label]) => (
        <label
          key={value}
          className="flex min-h-11 items-center gap-2.5 rounded-sm border border-edge px-3 font-bold has-checked:border-print has-checked:bg-print has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
        >
          <input
            type="radio"
            name="kind"
            value={value}
            defaultChecked={value === defaultValue}
            className="size-4 accent-white outline-none"
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

function RemoveItemDialog({
  orderId,
  item,
  onClose,
}: {
  orderId: number;
  item: OrderItem;
  onClose: () => void;
}) {
  const remove = useSave({
    send: () => api(`/orders/${orderId}/items/${item.id}`, { method: "DELETE" }),
    done: "Item excluído",
    onDone: onClose,
  });
  return (
    <ConfirmDialog
      title="Excluir item?"
      confirmLabel="Excluir item"
      onConfirm={() => remove.mutate()}
      onClose={onClose}
      busy={remove.isPending}
      error={remove.error}
    >
      <strong>{item.description}</strong> sai do orçamento e o total é refeito. A exclusão fica no
      histórico.
    </ConfirmDialog>
  );
}
