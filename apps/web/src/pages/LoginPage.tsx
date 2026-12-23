import type { SessionUser } from "@ordemcerta/api/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation } from "react-router";
import { Logo } from "../components/marks";
import { Button, FormError, TextField } from "../components/ui";
import { api, fieldErrors } from "../lib/api";
import { sessionQuery } from "../lib/session";
import { onSubmit } from "../lib/submit";

export default function LoginPage() {
  const queryClient = useQueryClient();
  const session = useQuery(sessionQuery);
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/painel";

  const signIn = useMutation({
    mutationFn: (form: FormData) =>
      api<SessionUser>("/auth/login", { method: "POST", body: Object.fromEntries(form) }),
    onSuccess: (user) => queryClient.setQueryData(sessionQuery.queryKey, user),
  });

  if (session.data) return <Navigate to={from} replace />;

  const errors = fieldErrors(signIn.error);
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <title>Entrar | OrdemCerta</title>
      <Copies />
      <main className="flex flex-col justify-center border-t-12 border-print bg-white px-5 py-12 sm:px-12 lg:border-0 lg:px-16">
        <div className="w-full max-w-md">
          <p className="flex items-center gap-3 text-2xl font-extrabold text-print">
            <Logo className="size-11" />
            OrdemCerta
          </p>
          <h1 className="mt-9 text-4xl sm:text-5xl">Uma ordem, quatro vias</h1>
          <p className="mt-3 text-lg text-soft">
            O cliente aprova pelo link, o mecânico não vê valores e o custo fica só com o dono.
          </p>
          <form onSubmit={onSubmit(signIn.mutate)} className="mt-8 grid gap-4" noValidate>
            <TextField
              label="E-mail"
              name="email"
              type="email"
              autoComplete="username"
              error={errors.email}
            />
            <TextField
              label="Senha"
              name="password"
              type="password"
              autoComplete="current-password"
              error={errors.password}
            />
            <FormError error={signIn.error} />
            <Button type="submit" busy={signIn.isPending} className="mt-1">
              Entrar
            </Button>
          </form>
          <p className="mt-8 border-t border-rule pt-4 text-sm text-soft">
            Projeto de demonstração, com oficina fictícia. As contas de teste estão no README do
            repositório.
          </p>
        </div>
      </main>
    </div>
  );
}

const COPIES = [
  { color: "bg-yellow", owner: "Dono", sees: "Tudo, com custo e margem" },
  { color: "bg-pink", owner: "Mecânico", sees: "O serviço, sem valores" },
  { color: "bg-blue", owner: "Atendente", sees: "O orçamento, sem custo" },
];

/** As quatro vias do talão em cascata, cada uma mostrando na aba de quem é. */
function Copies() {
  return (
    <div
      className="hidden items-center justify-center overflow-hidden p-10 lg:flex"
      aria-hidden="true"
    >
      <div className="relative h-[40rem] w-[31rem] -rotate-3">
        {COPIES.map(({ color, owner, sees }, index) => (
          <div
            key={owner}
            className={`absolute h-[29rem] w-[25rem] border border-rule shadow-[0_2px_10px_rgb(28_33_66/0.18)] ${color}`}
            style={{ top: `${index * 3.6}rem`, left: `${(3 - index) * 2}rem` }}
          >
            <p className="flex items-baseline justify-between gap-4 px-5 pt-4 leading-none text-print">
              <strong className="text-lg">{owner}</strong>
              <span>{sees}</span>
            </p>
          </div>
        ))}
        <CustomerCopy />
      </div>
    </div>
  );
}

function CustomerCopy() {
  const lines = [
    ["Pastilha de freio", "189,90"],
    ["Disco de freio, 2", "329,80"],
    ["Troca das pastilhas", "155,00"],
  ];
  return (
    <div className="absolute top-[10.8rem] left-0 h-[29rem] w-[25rem] border border-rule bg-white px-5 pt-4 shadow-[0_2px_10px_rgb(28_33_66/0.18)]">
      <p className="flex items-baseline justify-between gap-4 leading-none text-print">
        <strong className="text-lg">Cliente</strong>
        <span>O orçamento, para aprovar</span>
      </p>
      <p className="mt-5 flex items-center justify-between border-y-2 border-print py-3">
        <span className="plate text-xl" data-pattern="mercosul">
          XQA4B17
        </span>
        <span className="font-mono text-2xl font-bold text-number">Nº 1018</span>
      </p>
      <ul className="divide-y divide-rule">
        {lines.map(([item, value]) => (
          <li key={item} className="flex justify-between py-3">
            <span>{item}</span>
            <span>{value}</span>
          </li>
        ))}
      </ul>
      <p className="flex justify-between border-t-2 border-print pt-3 text-xl font-extrabold">
        <span className="text-print">Total</span>
        <span>R$ 674,70</span>
      </p>
      <p className="stamp mt-5 ml-3 text-ok">
        <strong className="text-3xl leading-none font-black tracking-wide uppercase">
          Aprovado
        </strong>
        <span className="mt-1 font-semibold">por Marina Alves</span>
      </p>
    </div>
  );
}
