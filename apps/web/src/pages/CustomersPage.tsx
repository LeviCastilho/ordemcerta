import type { CustomerSummary, Page } from "@ordemcerta/api/contracts";
import { formatPhone } from "@ordemcerta/api/format";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { NewCustomerDialog } from "../components/CustomerForms";
import { Plate } from "../components/marks";
import {
  Button,
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Pagination,
  TextField,
} from "../components/ui";
import { api } from "../lib/api";
import { useDebounced } from "../lib/use-debounced";

export default function CustomersPage() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useDebounced(text.trim());
  const customers = useQuery({
    queryKey: ["customers", { q, page }],
    queryFn: () =>
      api<Page<CustomerSummary>>(`/customers?${new URLSearchParams({ q, page: String(page) })}`),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Clientes"
        action={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-5" aria-hidden="true" />
            Novo cliente
          </Button>
        }
      />
      <div className="mb-4 max-w-md">
        <TextField
          label="Procurar na lista"
          type="search"
          placeholder="Placa, nome ou telefone"
          autoComplete="off"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setPage(1);
          }}
        />
      </div>

      {customers.error && (
        <ErrorState error={customers.error} onRetry={() => void customers.refetch()} />
      )}
      {customers.isPending && <Loading blocks={5} className="h-16" />}
      {customers.data?.total === 0 && (
        <EmptyState title={q ? "Ninguém encontrado" : "Nenhum cliente cadastrado"}>
          {q
            ? "Confira a placa ou tente só uma parte do nome."
            : "Cadastre o primeiro junto com o carro dele."}
        </EmptyState>
      )}
      {customers.data && customers.data.total > 0 && (
        <>
          <ul className="divide-y divide-rule border-y border-print">
            {customers.data.items.map(({ id, name, phone, vehicles }) => (
              <li key={id}>
                <Link
                  to={`/painel/clientes/${id}`}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-1 py-3 hover:bg-white/60 sm:px-3"
                >
                  <span className="leading-snug">
                    <span className="block font-bold">{name}</span>
                    <span className="block text-soft">{formatPhone(phone)}</span>
                  </span>
                  <span className="flex flex-wrap gap-2">
                    {vehicles.map(({ id, plate }) => (
                      <Plate key={id} plate={plate} />
                    ))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p role="status" className="text-soft">
              {customers.data.total === 1 ? "1 cliente" : `${customers.data.total} clientes`}
            </p>
            <Pagination {...customers.data} onChange={setPage} />
          </div>
        </>
      )}
      {creating && (
        <NewCustomerDialog
          onClose={() => setCreating(false)}
          onDone={({ id }) => void navigate(`/painel/clientes/${id}`)}
        />
      )}
    </>
  );
}
