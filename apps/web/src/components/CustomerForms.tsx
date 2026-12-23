import type { Customer, Vehicle } from "@ordemcerta/api/contracts";
import { formatPhone, formatPlate } from "@ordemcerta/api/format";
import { useState } from "react";
import { api, fieldErrors } from "../lib/api";
import { numberOf, parseInteger } from "../lib/numbers";
import { onSubmit } from "../lib/submit";
import { useSave } from "../lib/use-save";
import { Dialog } from "./Dialog";
import { Button, FormError, TextArea, TextField } from "./ui";

const customerBody = (form: FormData) => ({
  name: form.get("name"),
  phone: form.get("phone"),
  email: form.get("email"),
  note: form.get("note"),
});
const vehicleBody = (form: FormData) => ({
  plate: form.get("plate"),
  make: form.get("make"),
  model: form.get("model"),
  year: numberOf(form, "year", parseInteger),
  color: form.get("color"),
});

type Errors = Record<string, string>;

function CustomerFields({ customer, errors }: { customer?: Customer; errors: Errors }) {
  const [phone, setPhone] = useState(formatPhone(customer?.phone ?? ""));
  return (
    <>
      <TextField
        label="Nome"
        name="name"
        autoComplete="off"
        defaultValue={customer?.name}
        error={errors.name}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="WhatsApp"
          name="phone"
          type="tel"
          autoComplete="off"
          placeholder="(11) 91234-5678"
          value={phone}
          onChange={(event) => setPhone(formatPhone(event.target.value))}
          error={errors.phone}
        />
        <TextField
          label="E-mail (opcional)"
          name="email"
          type="email"
          autoComplete="off"
          defaultValue={customer?.email}
          error={errors.email}
        />
      </div>
      <TextArea
        label="Observação (opcional)"
        name="note"
        rows={2}
        defaultValue={customer?.note}
        error={errors.note}
      />
    </>
  );
}

function VehicleFields({
  vehicle,
  errors,
  prefix = "",
}: {
  vehicle?: Vehicle;
  errors: Errors;
  /** No cadastro conjunto, a API devolve os erros do veículo como "vehicle.plate". */
  prefix?: string;
}) {
  const field = (name: string) => ({ name, error: errors[prefix + name], autoComplete: "off" });
  return (
    <div className="grid grid-cols-2 gap-4">
      <TextField
        label="Placa"
        {...field("plate")}
        defaultValue={vehicle && formatPlate(vehicle.plate)}
        placeholder="ABC1D23"
        maxLength={8}
        className="uppercase"
      />
      <TextField label="Cor" {...field("color")} defaultValue={vehicle?.color} />
      <TextField label="Marca" {...field("make")} defaultValue={vehicle?.make} placeholder="Fiat" />
      <TextField
        label="Modelo"
        {...field("model")}
        defaultValue={vehicle?.model}
        placeholder="Uno Way"
      />
      <TextField
        label="Ano"
        {...field("year")}
        inputMode="numeric"
        maxLength={4}
        defaultValue={vehicle?.year}
      />
    </div>
  );
}

/** Na oficina, o cliente chega com um carro: os dois são cadastrados juntos. */
export function NewCustomerDialog({
  onDone,
  onClose,
}: {
  onDone: (created: { id: number; vehicleId: number }) => void;
  onClose: () => void;
}) {
  const save = useSave({
    send: (form: FormData) =>
      api<{ id: number; vehicleId: number }>("/customers", {
        method: "POST",
        body: { ...customerBody(form), vehicle: vehicleBody(form) },
      }),
    done: "Cliente cadastrado",
    onDone,
  });
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="Novo cliente" onClose={onClose}>
      <form onSubmit={onSubmit(save.mutate)} className="grid gap-4" noValidate>
        <CustomerFields errors={errors} />
        <h3 className="mt-2 border-t border-rule pt-4 text-lg text-print">Veículo</h3>
        <VehicleFields errors={errors} prefix="vehicle." />
        <FormError error={save.error} />
        <Button type="submit" busy={save.isPending} className="justify-self-end">
          Cadastrar cliente e veículo
        </Button>
      </form>
    </Dialog>
  );
}

export function EditCustomerDialog({
  customer,
  onClose,
}: {
  customer: Customer;
  onClose: () => void;
}) {
  const save = useSave({
    send: (form: FormData) =>
      api(`/customers/${customer.id}`, { method: "PUT", body: customerBody(form) }),
    done: "Cliente salvo",
    onDone: onClose,
  });
  return (
    <Dialog title="Editar cliente" onClose={onClose}>
      <form onSubmit={onSubmit(save.mutate)} className="grid gap-4" noValidate>
        <CustomerFields customer={customer} errors={fieldErrors(save.error)} />
        <FormError error={save.error} />
        <Button type="submit" busy={save.isPending} className="justify-self-end">
          Salvar cliente
        </Button>
      </form>
    </Dialog>
  );
}

/** Sem `vehicle`, cadastra mais um carro para o cliente. */
export function VehicleDialog({
  customerId,
  vehicle,
  onClose,
}: {
  customerId: number;
  vehicle?: Vehicle;
  onClose: () => void;
}) {
  const save = useSave({
    send: (form: FormData) =>
      api(vehicle ? `/vehicles/${vehicle.id}` : `/customers/${customerId}/vehicles`, {
        method: vehicle ? "PUT" : "POST",
        body: vehicleBody(form),
      }),
    done: "Veículo salvo",
    onDone: onClose,
  });
  return (
    <Dialog title={vehicle ? "Editar veículo" : "Novo veículo"} onClose={onClose}>
      <form onSubmit={onSubmit(save.mutate)} className="grid gap-4" noValidate>
        <VehicleFields vehicle={vehicle} errors={fieldErrors(save.error)} />
        <FormError error={save.error} />
        <Button type="submit" busy={save.isPending} className="justify-self-end">
          Salvar veículo
        </Button>
      </form>
    </Dialog>
  );
}
