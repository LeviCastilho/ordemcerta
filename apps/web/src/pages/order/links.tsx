import type { NewLink, OrderDetail } from "@ordemcerta/api/contracts";
import { formatDate, formatMoney, formatPlate, toLocal } from "@ordemcerta/api/format";
import { Check, Copy, ExternalLink, MessageCircle } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog, Dialog } from "../../components/Dialog";
import { Button, Cell, FormError, SelectField, TextField } from "../../components/ui";
import { api, fieldErrors } from "../../lib/api";
import { buttonClass } from "../../lib/button-class";
import { onSubmit } from "../../lib/submit";
import { useSave } from "../../lib/use-save";
import { whatsappLink } from "../../lib/whatsapp";

/** Leva o orçamento para o cliente: a API muda o status, grava a validade e gera o link. */
export function ApprovalDialog({ order, onClose }: { order: OrderDetail; onClose: () => void }) {
  const [link, setLink] = useState<NewLink | null>(null);
  const today = toLocal(new Date()).date;
  const send = useSave({
    send: (form: FormData) =>
      api<NewLink>(`/orders/${order.id}/approval-request`, {
        method: "POST",
        body: { validUntil: form.get("validUntil"), days: Number(form.get("days")) },
      }),
    onDone: setLink,
  });

  if (link) {
    return (
      <Dialog title="Orçamento pronto para enviar" onClose={onClose}>
        <ShareLink order={order} link={link} />
      </Dialog>
    );
  }
  const inAWeek = new Date(new Date(`${today}T12:00:00Z`).getTime() + 7 * 86_400_000);
  return (
    <Dialog title="Pedir aprovação" onClose={onClose}>
      <form onSubmit={onSubmit(send.mutate)} className="grid gap-4" noValidate>
        <p>
          {order.customer.name} vai receber um link com os itens e o total de{" "}
          <strong>{formatMoney(order.totals!.totalCents)}</strong>, e aprova ou recusa por lá.
        </p>
        <TextField
          label="Preços válidos até"
          name="validUntil"
          type="date"
          min={today}
          defaultValue={
            order.validUntil && order.validUntil >= today
              ? order.validUntil
              : inAWeek.toISOString().slice(0, 10)
          }
          hint="Depois desse dia, o cliente não consegue mais aprovar."
          error={fieldErrors(send.error).validUntil}
        />
        <LinkDays />
        <FormError error={send.error} />
        <Button type="submit" busy={send.isPending} className="justify-self-end">
          Gerar link do cliente
        </Button>
      </form>
    </Dialog>
  );
}

function LinkDays() {
  return (
    <SelectField label="Link funciona por" name="days" defaultValue="30">
      {[7, 15, 30, 60, 90].map((days) => (
        <option key={days} value={days}>
          {days} dias
        </option>
      ))}
    </SelectField>
  );
}

/** Aparece uma vez só: a API não guarda o link, então não tem como mostrar de novo. */
function ShareLink({ order, link }: { order: OrderDetail; link: NewLink }) {
  const { customer, vehicle, status, totals } = order;
  const url = `${location.origin}/os/${link.token}`;
  const car = `${vehicle.make} ${vehicle.model}, ${formatPlate(vehicle.plate)}`;
  const message =
    status === "AWAITING_APPROVAL"
      ? `Olá, ${customer.name}! O orçamento do seu carro (${car}) ficou em ${formatMoney(totals!.totalCents)}. Veja os itens e responda por aqui: ${url}`
      : `Olá, ${customer.name}! Acompanhe por aqui a ordem de serviço do seu carro (${car}): ${url}`;

  const [copy, setCopy] = useState<"done" | "failed" | null>(null);
  const CopyIcon = copy === "done" ? Check : Copy;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopy("done");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <div className="grid gap-4">
      <TextField
        label="Link do cliente"
        readOnly
        value={url}
        onFocus={(event) => event.target.select()}
        hint={`Funciona até ${formatDate(toLocal(link.expiresAt).date)}. Quem tiver este link vê a ordem, então mande só para o cliente.`}
      />
      <div className="flex flex-wrap gap-3">
        <a
          href={whatsappLink(customer.phone!, message)}
          target="_blank"
          rel="noreferrer"
          className={buttonClass()}
        >
          <MessageCircle className="size-5" aria-hidden="true" />
          Enviar pelo WhatsApp
        </a>
        <Button look="secondary" onClick={() => void copyLink()}>
          <CopyIcon className="size-5" aria-hidden="true" />
          {copy === "done" ? "Link copiado" : "Copiar link"}
        </Button>
        <a href={url} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
          <ExternalLink className="size-5" aria-hidden="true" />
          Abrir como cliente
        </a>
      </div>
      <p role="status" className={copy === "failed" ? "font-semibold text-number" : "sr-only"}>
        {copy === "done" && "Link copiado"}
        {copy === "failed" && "Não deu para copiar. Selecione o endereço e copie à mão."}
      </p>
      <p className="border-t border-rule pt-3 text-sm text-soft">
        Este link não aparece de novo. Se ele se perder, gere outro nesta ordem.
      </p>
    </div>
  );
}

export function LinkCell({ order }: { order: OrderDetail }) {
  const [dialog, setDialog] = useState<"create" | "revoke" | null>(null);
  const { link, status } = order;
  const close = () => setDialog(null);
  if (status === "CANCELED" && !link) return null;

  const canCreate = status !== "DRAFT" && status !== "CANCELED";
  const expired = link && new Date(link.expiresAt) < new Date();
  return (
    <Cell title="Link do cliente">
      <p>
        {link
          ? `${expired ? "Venceu" : "Funciona até"} ${expired ? "em " : ""}${formatDate(toLocal(link.expiresAt).date)}. Gerado por ${link.createdBy}.`
          : status === "DRAFT"
            ? "Sai quando você pedir a aprovação do orçamento."
            : "Nenhum link ativo."}
      </p>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-2">
        {canCreate && (
          <Button look="secondary" onClick={() => setDialog("create")}>
            {link ? "Gerar outro link" : "Gerar link"}
          </Button>
        )}
        {link && (
          <Button
            look="quiet"
            className={canCreate ? "" : "-ml-1"}
            onClick={() => setDialog("revoke")}
          >
            Desativar
          </Button>
        )}
      </div>
      {dialog === "create" && <CreateLinkDialog order={order} onClose={close} />}
      {dialog === "revoke" && <RevokeLinkDialog orderId={order.id} onClose={close} />}
    </Cell>
  );
}

function CreateLinkDialog({ order, onClose }: { order: OrderDetail; onClose: () => void }) {
  const [link, setLink] = useState<NewLink | null>(null);
  const [hadLink] = useState(Boolean(order.link));
  const create = useSave({
    send: (form: FormData) =>
      api<NewLink>(`/orders/${order.id}/link`, {
        method: "POST",
        body: { days: Number(form.get("days")) },
      }),
    onDone: setLink,
  });
  return (
    <Dialog title={link ? "Link pronto" : "Gerar link do cliente"} onClose={onClose}>
      {link ? (
        <ShareLink order={order} link={link} />
      ) : (
        <form onSubmit={onSubmit(create.mutate)} className="grid gap-4" noValidate>
          {hadLink && <p>O link que o cliente tem hoje para de funcionar na hora.</p>}
          <LinkDays />
          <FormError error={create.error} />
          <Button type="submit" busy={create.isPending} className="justify-self-end">
            Gerar link
          </Button>
        </form>
      )}
    </Dialog>
  );
}

function RevokeLinkDialog({ orderId, onClose }: { orderId: number; onClose: () => void }) {
  const revoke = useSave({
    send: () => api(`/orders/${orderId}/link`, { method: "DELETE" }),
    done: "Link desativado",
    onDone: onClose,
  });
  return (
    <ConfirmDialog
      title="Desativar o link?"
      confirmLabel="Desativar link"
      onConfirm={() => revoke.mutate()}
      onClose={onClose}
      busy={revoke.isPending}
      error={revoke.error}
    >
      O cliente deixa de ver a ordem na hora. Depois você pode gerar outro link.
    </ConfirmDialog>
  );
}
