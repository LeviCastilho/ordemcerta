import type { OrderStatus } from "./contracts";

/**
 * Como status, dinheiro, quantidade, placa, telefone e data aparecem. O site, a versão
 * para impressão, o PDF e as mensagens da API usam estas mesmas definições, então nunca
 * mostram coisas diferentes.
 */

export const STATUS_NAME: Record<OrderStatus, string> = {
  DRAFT: "rascunho",
  AWAITING_APPROVAL: "aguardando aprovação",
  APPROVED: "aprovada",
  IN_PROGRESS: "em execução",
  WAITING_PART: "aguardando peça",
  READY: "pronta",
  DELIVERED: "entregue",
  CANCELED: "cancelada",
};

const TIME_ZONE = "America/Sao_Paulo";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** 123450 vira "R$ 1.234,50". */
export const formatMoney = (cents: number): string => money.format(cents / 100);

const quantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
/** 150 vira "1,5". */
export const formatQuantity = (hundredths: number): string => quantity.format(hundredths / 100);

const integer = new Intl.NumberFormat("pt-BR");
/** 87500 vira "87.500 km". */
export const formatMileage = (km: number): string => `${integer.format(km)} km`;

/** A placa antiga leva hífen. A do Mercosul, não. */
export const formatPlate = (plate: string): string =>
  /^[A-Z]{3}\d{4}$/.test(plate) ? `${plate.slice(0, 3)}-${plate.slice(3)}` : plate;

/**
 * Telefone com máscara. Serve para o que vem da API ("5511912345678") e para o que
 * está sendo digitado, ainda incompleto.
 */
export function formatPhone(raw: string): string {
  const digits = raw
    .replace(/\D/g, "")
    .replace(/^0+/, "")
    .replace(/^55(?=\d{10})/, "")
    .slice(0, 11);
  if (digits.length < 3) return digits;
  const number = digits.slice(2);
  const split = number.length > 8 ? 5 : 4;
  const tail = number.length > split ? `-${number.slice(split)}` : "";
  return `(${digits.slice(0, 2)}) ${number.slice(0, split)}${tail}`;
}

/** "2026-12-23" vira "23/12/2026". */
export const formatDate = (date: string): string => date.split("-").reverse().join("/");

const localClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE,
  dateStyle: "short",
  timeStyle: "short",
});
/** Instante em UTC para o dia e a hora da oficina, mesmo que o aparelho esteja em outro fuso. */
export function toLocal(instant: string | Date): { date: string; time: string } {
  const [date, time] = localClock.format(new Date(instant)).split(" ");
  return { date: date!, time: time! };
}

/** "23/12/2026 às 14h32" */
export function formatMoment(instant: string | Date): string {
  const { date, time } = toLocal(instant);
  return `${formatDate(date)} às ${time.replace(":", "h")}`;
}
