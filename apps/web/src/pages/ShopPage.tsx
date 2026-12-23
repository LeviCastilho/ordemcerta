import type { Shop } from "@ordemcerta/api/contracts";
import { formatPhone } from "@ordemcerta/api/format";
import { useQuery } from "@tanstack/react-query";
import { Button, ErrorState, FormError, Loading, PageHeader, TextField } from "../components/ui";
import { api, fieldErrors } from "../lib/api";
import { useUser } from "../lib/session";
import { onSubmit } from "../lib/submit";
import { useSave } from "../lib/use-save";

export default function ShopPage() {
  const shop = useQuery({ queryKey: ["shop"], queryFn: () => api<Shop>("/shop") });
  return (
    <>
      <PageHeader title="Oficina">
        Aparece no orçamento, no PDF e na página que o cliente abre.
      </PageHeader>
      {shop.error && <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />}
      {shop.isPending && <Loading blocks={1} className="h-72 max-w-xl" />}
      {shop.data && <ShopForm shop={shop.data} />}
    </>
  );
}

function ShopForm({ shop }: { shop: Shop }) {
  const { isDemo } = useUser();
  const save = useSave({
    send: (form: FormData) =>
      api("/shop", {
        method: "PUT",
        body: {
          name: form.get("name"),
          address: form.get("address"),
          // Campo desativado não entra no formulário.
          phone: form.get("phone") ?? shop.phone,
        },
      }),
    done: "Dados da oficina salvos",
  });
  const errors = fieldErrors(save.error);
  return (
    <form onSubmit={onSubmit(save.mutate)} className="grid max-w-xl gap-5" noValidate>
      <TextField label="Nome" name="name" defaultValue={shop.name} error={errors.name} />
      <TextField
        label="Endereço"
        name="address"
        defaultValue={shop.address}
        error={errors.address}
      />
      <TextField
        label="WhatsApp"
        name="phone"
        type="tel"
        defaultValue={formatPhone(shop.phone)}
        disabled={isDemo}
        placeholder={isDemo ? "Sem número" : "(11) 91234-5678"}
        hint={
          isDemo
            ? "Travado na demonstração, para ninguém receber as mensagens dos outros."
            : "O cliente vê um botão para falar com este número."
        }
        error={errors.phone}
      />
      <FormError error={save.error} />
      <Button type="submit" busy={save.isPending} className="justify-self-start">
        Salvar dados
      </Button>
    </form>
  );
}
