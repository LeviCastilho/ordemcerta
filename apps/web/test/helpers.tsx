import type { ApiErrorBody, SessionUser } from "@ordemcerta/api/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, vi } from "vitest";
import { sessionQuery } from "../src/lib/session";
import { routes } from "../src/routes";

type Call = { method: string; path: string; body: unknown };
type Answer = unknown | ((call: Call) => unknown);

let signedIn: SessionUser | null = null;
let unexpected: string[] = [];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  const missing = unexpected;
  unexpected = [];
  expect(missing, "chamadas que o teste não previu").toEqual([]);
});

export const failure = (status: number, error: ApiErrorBody["error"]) =>
  Response.json({ error }, { status });

/** Responde às chamadas da API pela rota, sem os filtros, e guarda o que foi enviado. */
export function mockApi(custom: Record<string, Answer>): Call[] {
  const calls: Call[] = [];
  const answers: Record<string, Answer> = {
    "GET /auth/me": () => signedIn ?? failure(401, { code: "LOGIN", message: "Entre de novo." }),
    "GET /auth/demo-accounts": [],
    ...custom,
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const path = url.replace("/api", "");
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
    const call = { method, path, body };
    calls.push(call);

    const key = `${method} ${path.split("?")[0]}`;
    if (!(key in answers)) {
      unexpected.push(key);
      return failure(500, { code: "TEST", message: `Sem resposta no teste: ${key}` });
    }
    const answer = answers[key];
    const result = typeof answer === "function" ? answer(call) : answer;
    return result instanceof Response ? result : Response.json(result ?? null);
  });
  return calls;
}

const person = (id: number, name: string, role: SessionUser["role"]): SessionUser => ({
  id,
  name,
  role,
  email: `${role.toLowerCase()}@teste.example`,
  isDemo: false,
});
export const owner = person(1, "Lia", "OWNER");
export const attendant = person(2, "Rui", "ATTENDANT");
export const mechanic = person(3, "Téo", "MECHANIC");

/** Abre o site com as rotas de verdade, incluindo a proteção de cada cargo. */
export function open(path: string, user: SessionUser | null = null) {
  signedIn = user;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(sessionQuery.queryKey, user);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

// O jsdom não desenha: abrir e fechar só muda o atributo, e a rolagem não existe.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false;
};
window.scrollTo = () => {};
