import type { ApiErrorBody } from "@ordemcerta/api/contracts";

/** Erro com mensagem pronta para a tela. Status 0 é falta de conexão. */
export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Options = { method?: "POST" | "PUT" | "DELETE"; body?: unknown };

/** O site e a API ficam no mesmo endereço, em desenvolvimento e em produção. */
export async function api<T = void>(path: string, options: Options = {}): Promise<T> {
  const { method = "GET", body } = options;
  // Formulário com arquivo vai como está: o navegador escreve o cabeçalho certo.
  const isJson = body !== undefined && !(body instanceof FormData);
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: isJson ? { "content-type": "application/json" } : {},
      body: isJson ? JSON.stringify(body) : (body as FormData | undefined),
    });
  } catch {
    throw new RequestError(0, "Sem conexão com o servidor. Confira sua internet e tente de novo.");
  }

  const answer: unknown = await response.json().catch(() => undefined);
  if (response.ok) return answer as T;

  const error = (answer as ApiErrorBody | undefined)?.error;
  throw new RequestError(
    response.status,
    error?.message ?? "O servidor não respondeu como esperado. Tente de novo em instantes.",
    error?.fields,
  );
}

/** Erros por campo de um formulário, a partir do erro da mutação. */
export function fieldErrors(error: Error | null): Record<string, string> {
  return error instanceof RequestError ? error.fields : {};
}
