import type { OrderDetail, OrderStatus } from "@ordemcerta/api/contracts";
import { formatMoney } from "@ordemcerta/api/format";
import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "../../components/Dialog";
import { Button, FormError } from "../../components/ui";
import { api } from "../../lib/api";
import { useSave } from "../../lib/use-save";
import { ApprovalDialog } from "./links";

/** O nome do botão de cada mudança. Quais aparecem é a API que diz, em `allowed.statuses`. */
const ACTIONS: Partial<Record<OrderStatus, Partial<Record<OrderStatus, string>>>> = {
  DRAFT: { AWAITING_APPROVAL: "Pedir aprovação" },
  AWAITING_APPROVAL: { DRAFT: "Voltar para rascunho" },
  APPROVED: { IN_PROGRESS: "Começar o serviço" },
  IN_PROGRESS: { READY: "Serviço pronto" },
  WAITING_PART: { IN_PROGRESS: "A peça chegou" },
  READY: { DELIVERED: "Entregar ao cliente", IN_PROGRESS: "Voltar para execução" },
};
const ANYWHERE: Partial<Record<OrderStatus, string>> = {
  WAITING_PART: "Falta peça",
  AWAITING_APPROVAL: "Mudar o orçamento",
  CANCELED: "Cancelar ordem",
};

/** O passo que normalmente vem depois. É o único botão cheio da tela. */
const NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  DRAFT: "AWAITING_APPROVAL",
  APPROVED: "IN_PROGRESS",
  IN_PROGRESS: "READY",
  WAITING_PART: "IN_PROGRESS",
  READY: "DELIVERED",
};

type Confirmation = { title: string; label: string; look?: "primary"; text: ReactNode };

function confirmationFor(to: OrderStatus, order: OrderDetail): Confirmation | null {
  if (to === "CANCELED") {
    return {
      title: "Cancelar a ordem?",
      label: "Cancelar ordem",
      text: "Ela sai da lista de ordens em aberto e não muda mais. O histórico fica guardado.",
    };
  }
  if (to === "DELIVERED") {
    return {
      title: "Entregar ao cliente?",
      label: "Confirmar entrega",
      look: "primary",
      text: `A ordem fecha com ${formatMoney(order.totals!.totalCents)}, entra no faturamento do mês e não muda mais.`,
    };
  }
  if (to === "AWAITING_APPROVAL") {
    return {
      title: "Mudar o orçamento?",
      label: "Voltar para aprovação",
      look: "primary",
      text: "Os itens destravam para edição. A aprovação atual deixa de valer e o cliente precisa aprovar de novo.",
    };
  }
  return null;
}

export function StatusActions({ order }: { order: OrderDetail }) {
  const { status, allowed, items } = order;
  /** O status que está esperando confirmação. */
  const [target, setTarget] = useState<OrderStatus | null>(null);
  const [asking, setAsking] = useState(false);
  const move = useSave({
    send: (to: OrderStatus) =>
      api(`/orders/${order.id}/status`, { method: "PUT", body: { status: to } }),
    done: "Status atualizado",
    onDone: () => setTarget(null),
  });
  if (allowed.statuses.length === 0) return null;

  const next = NEXT[status];
  const statuses = allowed.statuses.toSorted((a, b) => Number(b === next) - Number(a === next));
  const confirmation = target && confirmationFor(target, order);

  function choose(to: OrderStatus) {
    move.reset();
    if (status === "DRAFT" && to === "AWAITING_APPROVAL") setAsking(true);
    else if (confirmationFor(to, order)) setTarget(to);
    else move.mutate(to);
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {statuses.map((to) => (
          <Button
            key={to}
            look={to === next ? "primary" : to === "CANCELED" ? "quiet" : "secondary"}
            busy={move.isPending && move.variables === to}
            disabled={move.isPending || (to === next && status === "DRAFT" && items.length === 0)}
            onClick={() => choose(to)}
          >
            {ACTIONS[status]?.[to] ?? ANYWHERE[to]}
          </Button>
        ))}
      </div>
      {status === "DRAFT" && items.length === 0 && (
        <p className="text-sm text-soft">Inclua pelo menos um item para pedir a aprovação.</p>
      )}
      {!confirmation && <FormError error={move.error} />}

      {asking && <ApprovalDialog order={order} onClose={() => setAsking(false)} />}
      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          confirmLabel={confirmation.label}
          look={confirmation.look}
          onConfirm={() => move.mutate(target!)}
          onClose={() => setTarget(null)}
          busy={move.isPending}
          error={move.error}
        >
          {confirmation.text}
        </ConfirmDialog>
      )}
    </div>
  );
}
