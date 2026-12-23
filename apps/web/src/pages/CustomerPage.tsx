import type { CustomerDetail, OrderSummary, Vehicle } from "@ordemcerta/api/contracts";
import { formatDate, formatMoney, formatPhone, toLocal } from "@ordemcerta/api/format";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { EditCustomerDialog, VehicleDialog } from "../components/CustomerForms";
import { OrderNumber, Plate, StatusTag } from "../components/marks";
import { Button, ErrorState, Loading, PageHeader } from "../components/ui";
import { api } from "../lib/api";
import { buttonClass } from "../lib/button-class";
import { whatsappLink } from "../lib/whatsapp";

export default function CustomerPage() {
  const { id } = useParams();
  const [editing, setEditing] = useState(false);
  /** O veículo em edição. "new" abre o cadastro de mais um. */
  const [vehicle, setVehicle] = useState<Vehicle | "new" | null>(null);
  const customer = useQuery({
    queryKey: ["customer", id],
    queryFn: () => api<CustomerDetail>(`/customers/${encodeURIComponent(id!)}`),
  });

  if (customer.error) {
    return <ErrorState error={customer.error} onRetry={() => void customer.refetch()} />;
  }
  if (!customer.data) return <Loading blocks={2} className="h-40" />;

  const { name, phone, email, note, vehicles } = customer.data;
  return (
    <>
      <PageHeader
        title={name}
        action={
          <div className="flex flex-wrap gap-3">
            <a
              href={whatsappLink(phone)}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("secondary")}
            >
              <MessageCircle className="size-5" aria-hidden="true" />
              WhatsApp
            </a>
            <Button look="secondary" onClick={() => setEditing(true)}>
              Editar cliente
            </Button>
          </div>
        }
      >
        {formatPhone(phone)}
        {email && `, ${email}`}
      </PageHeader>
      {note && <p className="mb-6 max-w-prose border-l-4 border-print pl-3">{note}</p>}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl text-print">{vehicles.length === 1 ? "Veículo" : "Veículos"}</h2>
        <Button look="secondary" onClick={() => setVehicle("new")}>
          <Plus className="size-5" aria-hidden="true" />
          Mais um veículo
        </Button>
      </div>
      <ul className="grid gap-5">
        {vehicles.map((item) => (
          <li key={item.id} className="border-2 border-print">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4">
              <Plate plate={item.plate} className="text-2xl" />
              <div className="flex-1 basis-36">
                <h3 className="text-lg">
                  {item.make} {item.model}
                </h3>
                <p className="text-soft">
                  {item.year}, {item.color.toLowerCase()}
                </p>
              </div>
              <div className="flex gap-3">
                <Link to={`/painel/ordens/nova?veiculo=${item.id}`} className={buttonClass()}>
                  Abrir ordem<span className="sr-only"> para {item.plate}</span>
                </Link>
                <Button look="quiet" onClick={() => setVehicle(item)}>
                  Editar<span className="sr-only"> {item.plate}</span>
                </Button>
              </div>
            </div>
            <VehicleOrders orders={item.orders} />
          </li>
        ))}
      </ul>

      {editing && <EditCustomerDialog customer={customer.data} onClose={() => setEditing(false)} />}
      {vehicle && (
        <VehicleDialog
          customerId={customer.data.id}
          vehicle={vehicle === "new" ? undefined : vehicle}
          onClose={() => setVehicle(null)}
        />
      )}
    </>
  );
}

function VehicleOrders({ orders }: { orders: OrderSummary[] }) {
  if (orders.length === 0) {
    return <p className="border-t border-rule px-4 py-3 text-soft">Nenhuma ordem ainda.</p>;
  }
  return (
    <ul className="divide-y divide-rule border-t border-rule">
      {orders.map(({ id, status, createdAt, totalCents = 0 }) => (
        <li key={id}>
          <Link
            to={`/painel/ordens/${id}`}
            className="grid grid-cols-[1fr_auto] items-center justify-items-start gap-x-4 gap-y-1.5 px-4 py-2.5 hover:bg-white/60 sm:grid-cols-[5rem_6rem_1fr_auto]"
          >
            <OrderNumber id={id} />
            <span className="justify-self-end text-soft sm:justify-self-start">
              {formatDate(toLocal(createdAt).date)}
            </span>
            <StatusTag status={status} />
            <span className="justify-self-end font-bold">
              {totalCents > 0 ? formatMoney(totalCents) : "Sem itens"}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
