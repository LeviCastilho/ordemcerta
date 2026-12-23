import type { Request } from "express";
import { z } from "zod";
import { ApiError, notFound } from "./errors";
import { parsePhone } from "./phone";
import { parsePlate } from "./plate";

z.config(z.locales.pt());

/** Valida a entrada ou responde 422 com a mensagem de cada campo. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join(".")] ??= issue.message;
  throw new ApiError(422, "INVALID_DATA", "Confira os campos destacados.", fields);
}

/** Lê um id da rota. Valor que não é número nunca corresponde a um registro. */
export function readId(req: Request, missing: string, param = "id"): number {
  const id = Number(req.params[param]);
  if (!Number.isSafeInteger(id) || id <= 0) throw notFound(missing);
  return id;
}

export const text = (label: string, min: number, max: number) =>
  z
    .string(`Preencha ${label}.`)
    .trim()
    .min(1, `Preencha ${label}.`)
    .min(min, `Use pelo menos ${min} caracteres.`)
    .max(max, `Use no máximo ${max} caracteres.`);

export const optionalText = (max: number) =>
  z.string().trim().max(max, `Use no máximo ${max} caracteres.`).default("");

export const email = z
  .string("Preencha o e-mail.")
  .trim()
  .toLowerCase()
  .max(190, "E-mail longo demais.")
  .pipe(z.email("Informe um e-mail válido."));

export const newPassword = z
  .string("Preencha a senha.")
  .min(10, "Use pelo menos 10 caracteres.")
  .max(128, "Use no máximo 128 caracteres.");

export const phone = z.string("Preencha o WhatsApp.").transform((raw, context) => {
  const parsed = parsePhone(raw);
  if (!parsed) {
    context.addIssue({ code: "custom", message: "Informe DDD e número, como (11) 91234-5678." });
    return z.NEVER;
  }
  return parsed;
});

export const optionalPhone = z.union([z.literal(""), phone]).default("");

export const optionalEmail = z.union([z.literal(""), email]).default("");

export const plate = z.string("Preencha a placa.").transform((raw, context) => {
  const parsed = parsePlate(raw);
  if (!parsed) {
    context.addIssue({ code: "custom", message: "Use uma placa como ABC1D23 ou ABC-1234." });
    return z.NEVER;
  }
  return parsed;
});

export const id = z.coerce.number().int().positive();
export const page = z.coerce.number().int().min(1).max(100_000).default(1);
export const search = z.string().trim().max(80).default("");
export const date = z.iso.date("Informe uma data válida.");

const number = new Intl.NumberFormat("pt-BR");

export const integer = (min: number, max: number) =>
  z
    .number("Informe um número.")
    .int("Use um número inteiro.")
    .min(min, `O mínimo é ${number.format(min)}.`)
    .max(max, `O máximo é ${number.format(max)}.`);

/** Valor em centavos, até R$ 99.999,99. */
export const cents = z
  .number("Informe um valor.")
  .int("Informe um valor válido.")
  .min(0, "O valor não pode ser negativo.")
  .max(9_999_999, "O máximo é R$ 99.999,99.");
