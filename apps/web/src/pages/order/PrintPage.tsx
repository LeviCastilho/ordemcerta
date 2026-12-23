import type { Quote } from "@ordemcerta/api/contracts";
import {
  formatDate,
  formatMileage,
  formatMoment,
  formatPhone,
  formatPlate,
} from "@ordemcerta/api/format";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import { ItemsTable, TotalsList } from "../../components/ItemsTable";
import { OrderNumber } from "../../components/marks";
import { Button, ErrorState, Loading } from "../../components/ui";
import { api } from "../../lib/api";
import { buttonClass } from "../../lib/button-class";

/** Versão para impressão do orçamento, com os mesmos dados do PDF. */
export default function PrintPage() {
  const { id } = useParams();
  const quote = useQuery({
    queryKey: ["quote", id],
    queryFn: () => api<Quote>(`/orders/${encodeURIComponent(id!)}/quote`),
  });
  return (
    <div className="mx-auto max-w-[52rem] px-4 py-6 print:max-w-none print:p-0">
      <title>{`Orçamento ${id}`}</title>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={`/painel/ordens/${id}`} className={buttonClass("secondary")}>
          Voltar para a ordem
        </Link>
        <Button disabled={!quote.data} onClick={() => window.print()}>
          <Printer className="size-5" aria-hidden="true" />
          Imprimir
        </Button>
      </header>
      {quote.error && <ErrorState error={quote.error} onRetry={() => void quote.refetch()} />}
      {quote.isPending && <Loading blocks={1} className="h-[60rem]" />}
      {quote.data && <Sheet quote={quote.data} />}
    </div>
  );
}

function Sheet({ quote }: { quote: Quote }) {
  const { shop, customer, vehicle, decision } = quote;
  return (
    <main className="bg-white p-5 sm:p-10 print:p-0 print:[print-color-adjust:exact]">
      <header className="flex flex-wrap justify-between gap-x-8 gap-y-4 border-b-2 border-print pb-4">
        <div>
          <p className="text-2xl leading-tight font-extrabold text-print">{shop.name}</p>
          <p className="mt-1 text-soft">{shop.address}</p>
          {shop.phone && <p className="text-soft">{formatPhone(shop.phone)}</p>}
        </div>
        <div className="sm:text-right">
          <h1 className="text-base text-print">Orçamento</h1>
          <OrderNumber id={quote.number} className="text-3xl leading-tight" />
          <p className="text-soft">Emitido em {formatDate(quote.date)}</p>
          {quote.validUntil && (
            <p className="font-bold">Válido até {formatDate(quote.validUntil)}</p>
          )}
        </div>
      </header>
      <div className="grid gap-x-8 gap-y-4 py-4 sm:grid-cols-2">
        <Block label="Cliente" title={customer.name}>
          {formatPhone(customer.phone)}
        </Block>
        <Block
          label="Veículo"
          title={`${formatPlate(vehicle.plate)}, ${vehicle.make} ${vehicle.model}`}
        >
          {vehicle.year}, {vehicle.color.toLowerCase()}, {formatMileage(quote.mileageKm)}
        </Block>
        <div className="sm:col-span-2">
          <p className="text-sm font-bold text-print">O que o cliente contou</p>
          <p className="whitespace-pre-line">{quote.complaint}</p>
        </div>
      </div>
      <ItemsTable items={quote.items} />
      <TotalsList totals={quote.totals} />
      <p className="mt-8 font-bold">
        {decision
          ? `${decision.kind === "APPROVED" ? "Aprovado" : "Recusado"} por ${decision.name} em ${formatMoment(decision.at)}, pelo link.`
          : "Para aprovar, use o link que a oficina enviou para você."}
      </p>
      <p className="mt-10 border-t border-rule pt-2 text-sm text-soft">
        Este orçamento não é nota fiscal.
      </p>
    </main>
  );
}

function Block({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return (
    <div className="leading-snug">
      <p className="text-sm font-bold text-print">{label}</p>
      <p className="text-lg font-bold">{title}</p>
      <p className="text-soft">{children}</p>
    </div>
  );
}
