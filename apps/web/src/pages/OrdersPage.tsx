import type { Dashboard, Mechanic, OrderSummary, Page } from "@ordemcerta/api/contracts";
import { formatMoney, STATUS_NAME } from "@ordemcerta/api/format";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { OrderNumber, Plate, StatusTag } from "../components/marks";
import {
  Button,
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Pagination,
  SelectField,
  TextField,
} from "../components/ui";
import { api } from "../lib/api";
import { buttonClass } from "../lib/button-class";
import { useUser } from "../lib/session";
import { useDebounced } from "../lib/use-debounced";

export default function OrdersPage() {
  const { role } = useUser();
  const isMechanic = role === "MECHANIC";
  return (
    <>
      <PageHeader
        title={isMechanic ? "Minhas ordens" : "Ordens de serviço"}
        action={
          !isMechanic && (
            <Link to="/painel/ordens/nova" className={buttonClass()}>
              <Plus className="size-5" aria-hidden="true" />
              Abrir ordem
            </Link>
          )
        }
      />
      {role === "OWNER" && <Indicators />}
      <OrderList isMechanic={isMechanic} />
    </>
  );
}

const month = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "America/Sao_Paulo" });

/** Os quatro números do dono. Cada um leva para as ordens que somou. */
function Indicators() {
  const dashboard = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<Dashboard>("/dashboard"),
  });
  if (dashboard.error) {
    return (
      <div className="mb-6">
        <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />
      </div>
    );
  }
  if (!dashboard.data) {
    return (
      <div className="mb-6">
        <Loading blocks={1} className="h-28" />
      </div>
    );
  }
  const { open, awaitingApproval, ready, delivered, revenueCents } = dashboard.data;
  const cells = [
    { label: "Ordens abertas", value: open, to: "/painel/ordens" },
    { label: "Aguardando aprovação", value: awaitingApproval, to: "?status=AWAITING_APPROVAL" },
    { label: "Prontas para retirada", value: ready, to: "?status=READY" },
    {
      label: `Faturamento de ${month.format(new Date())}`,
      value: formatMoney(revenueCents),
      note: delivered === 1 ? "1 ordem entregue" : `${delivered} ordens entregues`,
      to: "?status=DELIVERED",
    },
  ];
  return (
    <ul
      aria-label="Indicadores"
      className="mb-7 grid grid-cols-3 gap-px border-2 border-print bg-rule lg:grid-cols-[1fr_1fr_1fr_1.5fr]"
    >
      {cells.map(({ label, value, note, to }) => (
        <li key={label} className="bg-via max-lg:last:col-span-3">
          <Link
            to={to}
            className="flex h-full flex-col justify-between px-2.5 pt-3 pb-2 hover:bg-white/60 sm:px-4 lg:justify-start"
          >
            <span className="text-sm leading-tight font-bold text-print sm:text-base">{label}</span>
            <span className="mt-1 text-4xl leading-none font-extrabold">{value}</span>
            {note && <span className="text-sm text-soft">{note}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function OrderList({ isMechanic }: { isMechanic: boolean }) {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get("busca") ?? "");
  const status = params.get("status") ?? "OPEN";
  const mechanicId = params.get("mecanico") ?? "";
  const page = params.get("pagina") ?? "1";
  const q = useDebounced(text.trim());
  const filtered = params.size > 0;

  // Os filtros ficam no endereço: voltar de uma ordem não perde a lista que a pessoa montou.
  const change = (values: Record<string, string>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("pagina");
        for (const [name, value] of Object.entries(values)) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      },
      { replace: true },
    );

  const mechanics = useQuery({
    queryKey: ["mechanics"],
    queryFn: () => api<Mechanic[]>("/mechanics"),
    enabled: !isMechanic,
  });
  const orders = useQuery({
    queryKey: ["orders", { status, mechanicId, q, page }],
    queryFn: () => {
      const query = new URLSearchParams({ q, page });
      if (status !== "ALL") query.set("status", status);
      if (mechanicId) query.set("mechanicId", mechanicId);
      return api<Page<OrderSummary>>(`/orders?${query}`);
    },
    placeholderData: keepPreviousData,
  });

  return (
    <section aria-label="Lista de ordens">
      <div
        className={`mb-4 grid gap-x-4 gap-y-3 ${isMechanic ? "sm:grid-cols-2" : "grid-cols-2 lg:grid-cols-[14rem_14rem_minmax(0,1fr)]"}`}
      >
        <SelectField
          label="Status"
          value={status}
          onChange={(event) =>
            change({ status: event.target.value === "OPEN" ? "" : event.target.value })
          }
        >
          <option value="OPEN">Todas em aberto</option>
          {Object.entries(STATUS_NAME).map(([value, name]) => (
            <option key={value} value={value}>
              {name[0]!.toUpperCase() + name.slice(1)}
            </option>
          ))}
          <option value="ALL">Qualquer status</option>
        </SelectField>
        {!isMechanic && (
          <SelectField
            label="Mecânico"
            value={mechanicId}
            onChange={(event) => change({ mecanico: event.target.value })}
          >
            <option value="">Todos</option>
            {mechanics.data?.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
        )}
        <div className={isMechanic ? "" : "col-span-2 lg:col-span-1"}>
          <TextField
            label="Procurar na lista"
            type="search"
            placeholder={isMechanic ? "Nº, placa ou nome" : "Nº, placa, nome ou telefone"}
            autoComplete="off"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              change({ busca: event.target.value.trim() });
            }}
          />
        </div>
      </div>

      {orders.error && <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />}
      {orders.isPending && <Loading blocks={5} className="h-16" />}
      {orders.data?.total === 0 &&
        (filtered ? (
          <EmptyState
            title="Nenhuma ordem com esses filtros"
            action={
              <Button
                look="secondary"
                onClick={() => {
                  setText("");
                  setParams({}, { replace: true });
                }}
              >
                Limpar filtros
              </Button>
            }
          />
        ) : (
          <EmptyState title="Nenhuma ordem em aberto">
            {isMechanic
              ? "Quando o balcão passar um carro para você, a ordem aparece aqui."
              : "Quando um carro chegar, procure a placa na busca ali em cima e abra a ordem."}
          </EmptyState>
        ))}
      {orders.data && orders.data.total > 0 && (
        <>
          <div
            aria-hidden="true"
            data-simple={isMechanic || undefined}
            className="order-row hidden bg-print px-3 pt-2 pb-1.5 text-sm font-bold text-white lg:grid"
          >
            <span>Nº</span>
            <span>Placa</span>
            <span>Veículo e cliente</span>
            {!isMechanic && <span>Mecânico</span>}
            <span>Status</span>
            {!isMechanic && <span className="text-right">Total</span>}
          </div>
          <ul
            className={`divide-y divide-rule border-y border-print lg:border-t-0 ${orders.isPlaceholderData ? "opacity-60" : ""}`}
          >
            {orders.data.items.map((order) => (
              <li key={order.id}>
                <OrderRow order={order} />
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p role="status" className="text-soft">
              {orders.data.total === 1 ? "1 ordem" : `${orders.data.total} ordens`}
            </p>
            <Pagination {...orders.data} onChange={(next) => change({ pagina: String(next) })} />
          </div>
        </>
      )}
    </section>
  );
}

function OrderRow({ order }: { order: OrderSummary }) {
  const { vehicle, totalCents } = order;
  const hasValues = totalCents !== undefined;
  return (
    <Link
      to={`/painel/ordens/${order.id}`}
      data-simple={!hasValues || undefined}
      className="order-row px-1 py-3 hover:bg-white/60 lg:px-3"
    >
      <OrderNumber id={order.id} className="[grid-area:number]" />
      <Plate plate={vehicle.plate} className="justify-self-start [grid-area:plate]" />
      <span className="min-w-0 leading-snug [grid-area:vehicle]">
        <span className="block font-bold">
          {vehicle.make} {vehicle.model}
        </span>
        <span className="block text-soft">{order.customerName}</span>
      </span>
      <span className="justify-self-end text-right [grid-area:status] lg:justify-self-start lg:text-left">
        <StatusTag status={order.status} />
        {order.status === "DRAFT" && order.decision === "REFUSED" && (
          <span className="mt-0.5 block text-sm font-semibold text-number">Cliente recusou</span>
        )}
      </span>
      {hasValues && (
        <>
          <span className="text-soft [grid-area:mechanic]">
            {order.mechanic?.name ?? "Sem mecânico"}
          </span>
          <span className="justify-self-end [grid-area:total]">
            {totalCents > 0 ? (
              <strong>{formatMoney(totalCents)}</strong>
            ) : (
              <span className="text-soft">Sem itens</span>
            )}
          </span>
        </>
      )}
    </Link>
  );
}
