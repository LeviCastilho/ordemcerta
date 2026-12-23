import type { Mechanic, VehicleCard } from "@ordemcerta/api/contracts";
import { formatPhone } from "@ordemcerta/api/format";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { NewCustomerDialog } from "../components/CustomerForms";
import { Plate } from "../components/marks";
import {
  Button,
  ErrorState,
  FormError,
  Loading,
  PageHeader,
  SelectField,
  TextArea,
  TextField,
} from "../components/ui";
import { MIN_SEARCH, VehicleHits } from "../components/VehicleHits";
import { api, fieldErrors } from "../lib/api";
import { numberOf, parseInteger } from "../lib/numbers";
import { onSubmit } from "../lib/submit";
import { useSave } from "../lib/use-save";

export default function NewOrderPage() {
  const [params] = useSearchParams();
  const vehicleId = params.get("veiculo");
  return (
    <>
      <PageHeader title="Abrir ordem" />
      {vehicleId ? <OrderForm key={vehicleId} vehicleId={vehicleId} /> : <ChooseVehicle />}
    </>
  );
}

function ChooseVehicle() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  return (
    <div className="grid max-w-3xl gap-5">
      <TextField
        label="De quem é o carro?"
        type="search"
        placeholder="Placa, nome ou telefone"
        autoComplete="off"
        autoFocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {query.trim().length >= MIN_SEARCH && (
        <div className="border-y border-print">
          <VehicleHits query={query} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p>Primeira vez na oficina?</p>
        <Button look="secondary" onClick={() => setCreating(true)}>
          <Plus className="size-5" aria-hidden="true" />
          Cadastrar cliente e veículo
        </Button>
      </div>
      {creating && (
        <NewCustomerDialog
          onClose={() => setCreating(false)}
          onDone={({ vehicleId }) => void navigate(`?veiculo=${vehicleId}`)}
        />
      )}
    </div>
  );
}

function OrderForm({ vehicleId }: { vehicleId: string }) {
  const navigate = useNavigate();
  const card = useQuery({
    queryKey: ["vehicle", vehicleId],
    queryFn: () => api<VehicleCard>(`/vehicles/${encodeURIComponent(vehicleId)}`),
  });
  const mechanics = useQuery({
    queryKey: ["mechanics"],
    queryFn: () => api<Mechanic[]>("/mechanics"),
  });
  const save = useSave({
    send: (form: FormData) =>
      api<{ id: number }>("/orders", {
        method: "POST",
        body: {
          vehicleId: Number(vehicleId),
          mileageKm: numberOf(form, "mileageKm", parseInteger),
          complaint: form.get("complaint"),
          diagnosis: form.get("diagnosis"),
          mechanicId: Number(form.get("mechanicId")) || null,
        },
      }),
    done: "Ordem aberta",
    onDone: ({ id }) => void navigate(`/painel/ordens/${id}`),
  });

  if (card.error) return <ErrorState error={card.error} onRetry={() => void card.refetch()} />;
  if (!card.data) return <Loading blocks={1} className="h-96 max-w-3xl" />;

  const { vehicle, customer, openOrder } = card.data;
  const errors = fieldErrors(save.error);
  return (
    <div className="max-w-3xl border-2 border-print">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule px-4 py-4 sm:px-5">
        <Plate plate={vehicle.plate} className="text-2xl" />
        <div className="flex-1 basis-36">
          <p className="text-lg font-bold">
            {vehicle.make} {vehicle.model}, {vehicle.year}
          </p>
          <p className="text-soft">
            {customer.name},{" "}
            <span className="whitespace-nowrap">{formatPhone(customer.phone)}</span>
          </p>
        </div>
        <Link
          to="/painel/ordens/nova"
          className="font-bold text-print underline underline-offset-4"
        >
          Trocar de carro
        </Link>
      </div>
      {openOrder && (
        <p className="border-b border-rule bg-amber px-4 py-3 sm:px-5">
          Este carro já tem a{" "}
          <Link to={`/painel/ordens/${openOrder.id}`} className="font-bold underline">
            ordem {openOrder.id}
          </Link>{" "}
          em aberto. Abra outra só se for um serviço separado.
        </p>
      )}
      <form onSubmit={onSubmit(save.mutate)} className="grid gap-5 px-4 py-5 sm:px-5" noValidate>
        <TextArea
          label="O que o cliente contou"
          name="complaint"
          placeholder="Barulho ao frear, principalmente na descida"
          error={errors.complaint}
        />
        <TextArea
          label="Diagnóstico (opcional)"
          name="diagnosis"
          hint="Pode ficar para depois. O mecânico também preenche."
          error={errors.diagnosis}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Quilometragem"
            name="mileageKm"
            inputMode="numeric"
            autoComplete="off"
            placeholder="87.500"
            error={errors.mileageKm}
          />
          <SelectField label="Mecânico" name="mechanicId" error={errors.mechanicId}>
            <option value="">Escolher depois</option>
            {mechanics.data?.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
        </div>
        <FormError error={save.error ?? mechanics.error} />
        <Button type="submit" busy={save.isPending} className="justify-self-start">
          Abrir ordem
        </Button>
      </form>
    </div>
  );
}
