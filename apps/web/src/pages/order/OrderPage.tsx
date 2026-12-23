import type { Mechanic, OrderDetail } from "@ordemcerta/api/contracts";
import { formatMileage, formatMoment, formatPhone } from "@ordemcerta/api/format";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FileDown, Printer } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { Dialog } from "../../components/Dialog";
import { OrderNumber, Plate, Stamp, StatusTag, Track } from "../../components/marks";
import {
  Button,
  Cell,
  ErrorState,
  FormError,
  Loading,
  SelectField,
  TextArea,
  TextField,
} from "../../components/ui";
import { api, fieldErrors } from "../../lib/api";
import { buttonClass } from "../../lib/button-class";
import { numberOf, parseInteger } from "../../lib/numbers";
import { useUser } from "../../lib/session";
import { onSubmit } from "../../lib/submit";
import { useSave } from "../../lib/use-save";
import { HistoryCell } from "./HistoryCell";
import { ItemsCell } from "./ItemsCell";
import { LinkCell } from "./links";
import { PhotosCell } from "./PhotosCell";
import { StatusActions } from "./StatusActions";

export default function OrderPage() {
  const { id } = useParams();
  const isOffice = useUser().role !== "MECHANIC";
  const query = useQuery({
    queryKey: ["order", id],
    queryFn: () => api<OrderDetail>(`/orders/${encodeURIComponent(id!)}`),
    // Com o orçamento na mão do cliente, a resposta aparece sozinha na tela do balcão.
    refetchInterval: ({ state }) => (state.data?.status === "AWAITING_APPROVAL" ? 15_000 : false),
  });

  if (query.error && !query.data) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (!query.data) return <Loading blocks={2} className="h-56" />;

  const order = query.data;
  return (
    <>
      <title>{`Ordem ${order.id} | OrdemCerta`}</title>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <Link
          to="/painel/ordens"
          className="flex min-h-11 items-center gap-1.5 font-bold text-print underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
          {isOffice ? "Todas as ordens" : "Minhas ordens"}
        </Link>
        {isOffice && order.items.length > 0 && (
          <div className="flex gap-3">
            <Link to="imprimir" className={buttonClass("secondary")}>
              <Printer className="size-5" aria-hidden="true" />
              Imprimir
            </Link>
            <a
              href={`/api/orders/${order.id}/quote.pdf`}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("secondary")}
            >
              <FileDown className="size-5" aria-hidden="true" />
              PDF
            </a>
          </div>
        )}
      </div>

      <div className="border-2 border-print">
        <OrderHeader order={order} />
        <div className="grid gap-4 border-t border-rule px-4 py-4 sm:px-5">
          <Track status={order.status} />
          {order.status === "AWAITING_APPROVAL" && (
            <p>Esperando {order.customer.name} responder ao orçamento pelo link.</p>
          )}
          <StatusActions order={order} />
        </div>
        <div className="grid border-t border-rule lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="divide-y divide-rule">
            <div className="grid divide-y divide-rule md:grid-cols-2 md:divide-x md:divide-y-0">
              <Cell title="O que o cliente contou">
                <p className="whitespace-pre-line">{order.complaint}</p>
              </Cell>
              <DiagnosisCell order={order} />
            </div>
            <ItemsCell order={order} />
            <PhotosCell order={order} />
          </div>
          <div className="divide-y divide-rule border-t border-rule lg:border-t-0 lg:border-l">
            {isOffice && <LinkCell order={order} />}
            <HistoryCell history={order.history} />
          </div>
        </div>
      </div>
    </>
  );
}

function OrderHeader({ order }: { order: OrderDetail }) {
  const { vehicle, customer, mechanic, decision, status } = order;
  const [editing, setEditing] = useState(false);
  // Em rascunho, o orçamento está mudando: só interessa saber se o cliente recusou o anterior.
  const stamp = decision && (status !== "DRAFT" || decision.kind === "REFUSED") ? decision : null;
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-5 px-4 py-4 sm:px-5">
      <div className="grid gap-3">
        <h1 className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="sr-only">Ordem de serviço</span>
          <OrderNumber id={order.id} className="text-3xl leading-none" />
          <StatusTag status={status} />
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Plate plate={vehicle.plate} className="text-3xl" />
          <div>
            <p className="text-xl leading-tight font-extrabold">
              {vehicle.make} {vehicle.model}
            </p>
            <p className="text-soft">
              {vehicle.year}, {vehicle.color.toLowerCase()}
            </p>
          </div>
        </div>
      </div>
      {stamp && (
        <div className="px-2 py-1 text-base sm:mr-2">
          <Stamp decision={stamp} />
        </div>
      )}
      <dl className="grid basis-full grid-cols-2 gap-x-6 gap-y-3 border-t border-rule pt-3 md:grid-cols-4">
        <Fact label="Cliente">
          {customer.id ? (
            <Link
              to={`/painel/clientes/${customer.id}`}
              className="font-bold underline underline-offset-4"
            >
              {customer.name}
            </Link>
          ) : (
            <span className="font-bold">{customer.name}</span>
          )}
          {customer.phone && <span className="block text-soft">{formatPhone(customer.phone)}</span>}
        </Fact>
        <Fact label="Mecânico">{mechanic?.name ?? "Ainda sem mecânico"}</Fact>
        <Fact label="Quilometragem">{formatMileage(order.mileageKm)}</Fact>
        <Fact label="Aberta em">{formatMoment(order.createdAt)}</Fact>
      </dl>
      {customer.id && order.allowed.changes && (
        <Button look="quiet" className="-my-3 -ml-1" onClick={() => setEditing(true)}>
          Editar dados da ordem
        </Button>
      )}
      {editing && <DataDialog order={order} onClose={() => setEditing(false)} />}
    </header>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="leading-snug">
      <dt className="text-sm font-bold text-print">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function DataDialog({ order, onClose }: { order: OrderDetail; onClose: () => void }) {
  const mechanics = useQuery({
    queryKey: ["mechanics"],
    queryFn: () => api<Mechanic[]>("/mechanics"),
  });
  const [mechanicId, setMechanicId] = useState(order.mechanic?.id ?? 0);
  const save = useSave({
    send: (form: FormData) =>
      api(`/orders/${order.id}`, {
        method: "PUT",
        body: {
          mileageKm: numberOf(form, "mileageKm", parseInteger),
          complaint: form.get("complaint"),
          mechanicId: mechanicId || null,
        },
      }),
    done: "Ordem salva",
    onDone: onClose,
  });
  const errors = fieldErrors(save.error);
  // Quem já está na ordem continua na lista mesmo enquanto os outros não chegam.
  const options = [
    ...(order.mechanic ? [order.mechanic] : []),
    ...(mechanics.data ?? []).filter(({ id }) => id !== order.mechanic?.id),
  ];
  return (
    <Dialog title="Dados da ordem" onClose={onClose}>
      <form onSubmit={onSubmit(save.mutate)} className="grid gap-4" noValidate>
        <TextArea
          label="O que o cliente contou"
          name="complaint"
          defaultValue={order.complaint}
          error={errors.complaint}
        />
        <TextField
          label="Quilometragem"
          name="mileageKm"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={order.mileageKm}
          error={errors.mileageKm}
        />
        <SelectField
          label="Mecânico"
          value={mechanicId}
          onChange={(event) => setMechanicId(Number(event.target.value))}
          hint="O mecânico só enxerga as ordens que estão com ele."
          error={errors.mechanicId}
        >
          <option value={0}>Ainda sem mecânico</option>
          {options.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </SelectField>
        <FormError error={save.error ?? mechanics.error} />
        <Button type="submit" busy={save.isPending} className="justify-self-end">
          Salvar dados
        </Button>
      </form>
    </Dialog>
  );
}

function DiagnosisCell({ order }: { order: OrderDetail }) {
  const [editing, setEditing] = useState(false);
  const save = useSave({
    send: (form: FormData) =>
      api(`/orders/${order.id}/diagnosis`, {
        method: "PUT",
        body: { diagnosis: form.get("diagnosis") },
      }),
    done: "Diagnóstico salvo",
    onDone: () => setEditing(false),
  });

  if (editing) {
    return (
      <form onSubmit={onSubmit(save.mutate)} className="grid gap-3 px-4 py-4 sm:px-5" noValidate>
        <TextArea
          label="Diagnóstico"
          name="diagnosis"
          rows={4}
          autoFocus
          defaultValue={order.diagnosis}
          error={fieldErrors(save.error).diagnosis}
        />
        <FormError error={save.error} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" busy={save.isPending}>
            Salvar diagnóstico
          </Button>
          <Button look="quiet" onClick={() => setEditing(false)}>
            Voltar
          </Button>
        </div>
      </form>
    );
  }
  return (
    <Cell
      title="Diagnóstico"
      action={
        order.allowed.changes && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="-my-2.5 min-h-11 px-1 font-bold text-print underline underline-offset-4 hover:text-ink"
          >
            {order.diagnosis ? "Editar" : "Preencher"}
            <span className="sr-only"> diagnóstico</span>
          </button>
        )
      }
    >
      <p className={`whitespace-pre-line ${order.diagnosis ? "" : "text-soft"}`}>
        {order.diagnosis || "Ainda não preenchido."}
      </p>
    </Cell>
  );
}
