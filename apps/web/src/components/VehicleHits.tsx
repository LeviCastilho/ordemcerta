import type { VehicleCard } from "@ordemcerta/api/contracts";
import { formatPhone } from "@ordemcerta/api/format";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../lib/api";
import { buttonClass } from "../lib/button-class";
import { useDebounced } from "../lib/use-debounced";
import { Plate } from "./marks";
import { ErrorState, Loading } from "./ui";

export const MIN_SEARCH = 2;

/** Carros encontrados por placa, nome ou telefone, já com o próximo passo de cada um. */
export function VehicleHits({ query }: { query: string }) {
  const q = useDebounced(query.trim());
  const hits = useQuery({
    queryKey: ["search", q],
    queryFn: () => api<VehicleCard[]>(`/search?${new URLSearchParams({ q })}`),
    enabled: q.length >= MIN_SEARCH,
    placeholderData: keepPreviousData,
  });

  if (hits.error) return <ErrorState error={hits.error} onRetry={() => void hits.refetch()} />;
  if (!hits.data) return <Loading blocks={1} className="h-16" />;
  if (hits.data.length === 0) {
    return (
      <p role="status" className="py-3">
        Nenhum carro com “{q}”.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-rule">
      {hits.data.map(({ vehicle, customer, openOrder }) => (
        <li key={vehicle.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div className="w-28">
            <Plate plate={vehicle.plate} className="text-lg" />
          </div>
          <div className="min-w-0 flex-1 basis-40">
            <p className="font-bold">
              {vehicle.make} {vehicle.model}
            </p>
            <p className="text-soft">
              <Link
                to={`/painel/clientes/${customer.id}`}
                className="underline underline-offset-4 hover:text-ink"
              >
                {customer.name}
              </Link>
              , <span className="whitespace-nowrap">{formatPhone(customer.phone)}</span>
            </p>
          </div>
          {openOrder ? (
            <Link to={`/painel/ordens/${openOrder.id}`} className={buttonClass("secondary")}>
              Ver ordem {openOrder.id}
            </Link>
          ) : (
            <Link to={`/painel/ordens/nova?veiculo=${vehicle.id}`} className={buttonClass()}>
              Abrir ordem<span className="sr-only"> para {vehicle.plate}</span>
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
