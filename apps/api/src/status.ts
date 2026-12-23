import type { OrderStatus, Role } from "./contracts";

const OFFICE: Role[] = ["OWNER", "ATTENDANT"];
const EVERYONE: Role[] = [...OFFICE, "MECHANIC"];

/**
 * Para onde cada status pode ir e quem pode levar. O que não está aqui é recusado.
 *
 * "Aprovada" não é destino de ninguém da oficina: só o cliente chega lá, pelo link.
 * Os status que voltam para "aguardando aprovação" são o único jeito de mudar os
 * itens depois de aprovados, e o cliente precisa aprovar de novo.
 */
const TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, Role[]>>> = {
  DRAFT: { AWAITING_APPROVAL: OFFICE, CANCELED: OFFICE },
  AWAITING_APPROVAL: { DRAFT: OFFICE, CANCELED: OFFICE },
  APPROVED: {
    IN_PROGRESS: EVERYONE,
    WAITING_PART: EVERYONE,
    AWAITING_APPROVAL: OFFICE,
    CANCELED: OFFICE,
  },
  IN_PROGRESS: {
    READY: EVERYONE,
    WAITING_PART: EVERYONE,
    AWAITING_APPROVAL: OFFICE,
    CANCELED: OFFICE,
  },
  WAITING_PART: { IN_PROGRESS: EVERYONE, AWAITING_APPROVAL: OFFICE, CANCELED: OFFICE },
  READY: { DELIVERED: OFFICE, IN_PROGRESS: EVERYONE },
  DELIVERED: {},
  CANCELED: {},
};

export type TransitionCheck = "ok" | "invalid" | "forbidden";

export function checkTransition(from: OrderStatus, to: OrderStatus, role: Role): TransitionCheck {
  const roles = TRANSITIONS[from][to];
  if (!roles) return "invalid";
  return roles.includes(role) ? "ok" : "forbidden";
}

export const nextStatuses = (from: OrderStatus, role: Role): OrderStatus[] =>
  (Object.keys(TRANSITIONS[from]) as OrderStatus[]).filter(
    (to) => checkTransition(from, to, role) === "ok",
  );

/** Depois de aprovados, os itens não mudam sem a ordem voltar para "aguardando aprovação". */
export const itemsUnlocked = (status: OrderStatus): boolean =>
  status === "DRAFT" || status === "AWAITING_APPROVAL";

/** Entregue ou cancelada, a ordem vira registro e não muda mais. */
export const isClosed = (status: OrderStatus): boolean =>
  status === "DELIVERED" || status === "CANCELED";

export const CLOSED_STATUSES: OrderStatus[] = ["DELIVERED", "CANCELED"];
