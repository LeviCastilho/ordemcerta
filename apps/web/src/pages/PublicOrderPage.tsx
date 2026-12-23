import type { PublicOrder } from "@ordemcerta/api/contracts";
import { formatDate, formatMoney, formatPhone } from "@ordemcerta/api/format";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { ItemsTable, TotalsList } from "../components/ItemsTable";
import { OrderNumber, Plate, Stamp, Track } from "../components/marks";
import { Button, FormError, Loading, TextField } from "../components/ui";
import { api, fieldErrors, RequestError } from "../lib/api";
import { buttonClass } from "../lib/button-class";
import { PHOTO } from "../lib/labels";
import { whatsappLink } from "../lib/whatsapp";

const pathOf = (token: string) => `/public/orders/${encodeURIComponent(token)}`;

const orderQuery = (token: string) =>
  queryOptions({
    queryKey: ["public", token],
    queryFn: () => api<PublicOrder>(pathOf(token)),
  });

/** A via do cliente. Abre pelo WhatsApp, sem login, e não carrega nada do painel. */
export default function PublicOrderPage() {
  const token = useParams().token!;
  const order = useQuery(orderQuery(token));

  return (
    <div className="mx-auto max-w-2xl pb-10 sm:px-4 sm:pt-8">
      <title>
        {order.data ? `Ordem ${order.data.number} | ${order.data.shop.name}` : "Ordem de serviço"}
      </title>
      <div className="h-3 bg-print" />
      <main className="perforated bg-white px-4 pt-6 pb-8 sm:px-8">
        {order.data ? (
          <Order token={token} order={order.data} />
        ) : order.error ? (
          <Failure error={order.error} onRetry={() => void order.refetch()} />
        ) : (
          <Loading blocks={3} className="h-32" />
        )}
      </main>
      {order.data?.isDemo && (
        <footer className="px-4 pt-5 text-center text-sm text-balance">
          Página de demonstração. A oficina e este orçamento são fictícios.
        </footer>
      )}
    </div>
  );
}

/** O que está acontecendo com o carro, em palavras de quem é o dono dele. */
function describe(order: PublicOrder): { title: string; text: string } {
  switch (order.status) {
    case "DRAFT":
      return order.decision?.kind === "REFUSED"
        ? {
            title: "Você recusou o orçamento",
            text: "A oficina já sabe. Se ela fizer outro, ele aparece aqui, neste mesmo link.",
          }
        : {
            title: "A oficina está montando seu orçamento",
            text: "Quando ele ficar pronto, aparece aqui, neste mesmo link.",
          };
    case "AWAITING_APPROVAL":
      return order.quoteExpired
        ? {
            title: "Os preços deste orçamento venceram",
            text: `Eles valiam até ${formatDate(order.validUntil!)}. Peça um orçamento novo à oficina.`,
          }
        : {
            title: `Seu orçamento ficou em ${formatMoney(order.totals!.totalCents)}`,
            text: "Confira os itens e responda no fim da página.",
          };
    case "APPROVED":
      return { title: "Orçamento aprovado", text: "Agora o serviço entra na fila da oficina." };
    case "IN_PROGRESS":
      return { title: "Seu carro está em serviço", text: "Quando ficar pronto, aparece aqui." };
    case "WAITING_PART":
      return { title: "Falta chegar uma peça", text: "O serviço continua assim que ela chegar." };
    case "READY":
      return { title: "Seu carro está pronto", text: "Já pode buscar na oficina." };
    case "DELIVERED":
      return { title: "Carro entregue", text: "Guarde este link para consultar o que foi feito." };
    case "CANCELED":
      return { title: "Esta ordem foi cancelada", text: "Se ficou dúvida, fale com a oficina." };
  }
}

function Order({ token, order }: { token: string; order: PublicOrder }) {
  const { shop, vehicle, decision, photos } = order;
  const { title, text } = describe(order);
  const heading = useRef<HTMLHeadingElement>(null);
  const [answered, setAnswered] = useState(false);
  // A resposta troca a página inteira: leva a pessoa, e o leitor de tela, para o começo.
  useEffect(() => {
    if (answered) heading.current!.focus();
  }, [answered]);

  return (
    <>
      <header className="flex items-start justify-between gap-4 border-b border-rule pb-4">
        <div className="leading-snug">
          <p className="text-lg font-extrabold text-print">{shop.name}</p>
          <p className="text-sm text-soft">{shop.address}</p>
        </div>
        <OrderNumber id={order.number} className="text-lg" />
      </header>

      <div className="grid gap-5 py-6">
        <div>
          <h1 ref={heading} tabIndex={-1} className="text-3xl text-ink outline-none">
            {title}
          </h1>
          <p className="mt-2 text-lg text-soft">{text}</p>
        </div>
        {decision && (
          <div className={`py-1 pl-1 ${answered ? "animate-[stamp_0.35s_ease-out]" : ""}`}>
            <Stamp decision={decision} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Plate plate={vehicle.plate} className="text-2xl" />
          <p className="leading-snug">
            <span className="block font-bold">
              {vehicle.make} {vehicle.model}
            </span>
            <span className="block text-soft">
              {vehicle.year}, {vehicle.color.toLowerCase()}
            </span>
          </p>
        </div>
        <Track status={order.status} />
      </div>

      {order.totals && (
        <Part title="Itens">
          <ItemsTable items={order.items} />
          <TotalsList totals={order.totals} />
        </Part>
      )}
      {photos.length > 0 && (
        <Part title="Fotos">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map(({ id, category }) => (
              <li key={id}>
                <a
                  href={`/api${pathOf(token)}/photos/${id}/full`}
                  target="_blank"
                  rel="noreferrer"
                  className="block"
                >
                  <img
                    src={`/api${pathOf(token)}/photos/${id}/thumb`}
                    alt=""
                    loading="lazy"
                    className="aspect-4/3 w-full border border-rule object-cover"
                  />
                  <span className="mt-1 block text-sm font-bold underline underline-offset-4">
                    {PHOTO[category]}
                    <span className="sr-only">, abrir foto</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {order.canDecide && (
        <Part title="Sua resposta">
          <Decision token={token} order={order} onDone={() => setAnswered(true)} />
        </Part>
      )}
      {shop.phone && (
        <a
          href={whatsappLink(shop.phone)}
          target="_blank"
          rel="noreferrer"
          className={`${buttonClass("secondary")} mt-6`}
        >
          <MessageCircle className="size-5" aria-hidden="true" />
          Falar com a oficina: {formatPhone(shop.phone)}
        </a>
      )}
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-rule py-5">
      <h2 className="mb-2 text-lg text-print">{title}</h2>
      {children}
    </section>
  );
}

function Decision({
  token,
  order,
  onDone,
}: {
  token: string;
  order: PublicOrder;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const answer = useMutation({
    mutationFn: (decision: "APPROVED" | "REFUSED") =>
      api<PublicOrder>(`${pathOf(token)}/decision`, {
        method: "POST",
        body: { decision, name, quoteVersion: order.quoteVersion },
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(orderQuery(token).queryKey, updated);
      onDone();
    },
    onError: (error) => {
      // O orçamento mudou enquanto a pessoa lia. Mostra o novo, e o nome digitado fica.
      if (error instanceof RequestError && error.status === 409) {
        void queryClient.invalidateQueries(orderQuery(token));
      }
    },
  });

  return (
    // A tecla Enter não envia: aprovar é um compromisso e precisa de um toque no botão certo.
    <form onSubmit={(event) => event.preventDefault()} className="grid gap-4" noValidate>
      <TextField
        label="Seu nome"
        autoComplete="name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        hint="Fica registrado com a data e a hora da resposta."
        error={fieldErrors(answer.error).name}
      />
      <FormError error={answer.error} />
      <div className="flex flex-col gap-3 sm:flex-row">
        {!order.quoteExpired && (
          <Button
            busy={answer.isPending && answer.variables === "APPROVED"}
            disabled={answer.isPending}
            onClick={() => answer.mutate("APPROVED")}
            className="min-h-14 px-6 text-lg"
          >
            Aprovar {formatMoney(order.totals!.totalCents)}
          </Button>
        )}
        <Button
          look="secondary"
          busy={answer.isPending && answer.variables === "REFUSED"}
          disabled={answer.isPending}
          onClick={() => answer.mutate("REFUSED")}
          className="min-h-14 px-6"
        >
          Recusar
        </Button>
      </div>
      {!order.quoteExpired && (
        <p className="text-sm text-soft">
          Ao aprovar, você autoriza a oficina a fazer os itens acima por este valor
          {order.validUntil && `, que vale até ${formatDate(order.validUntil)}`}.
        </p>
      )}
    </form>
  );
}

function Failure({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const status = error instanceof RequestError ? error.status : 0;
  const linkProblem = status === 404 || status === 410;
  return (
    <div role="alert" className="grid justify-items-start gap-4 py-10">
      <h1 className="text-3xl">Não deu para abrir a ordem</h1>
      <p className="text-lg text-soft">{error.message}</p>
      {!linkProblem && <Button onClick={onRetry}>Tentar de novo</Button>}
    </div>
  );
}
