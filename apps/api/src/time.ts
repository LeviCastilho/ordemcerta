import { DateTime } from "luxon";

/** O banco guarda tudo em UTC. O dia e o mês da oficina são os de São Paulo. */
export const TIME_ZONE = "America/Sao_Paulo";

const toLocal = (instant: Date) => DateTime.fromJSDate(instant, { zone: TIME_ZONE });

/** Dia no calendário local, como "2026-12-23". */
export const localDate = (instant: Date): string => toLocal(instant).toISODate()!;

export const addDays = (date: string, days: number): string =>
  DateTime.fromISO(date, { zone: TIME_ZONE }).plus({ days }).toISODate()!;

export const daysFrom = (instant: Date, days: number): Date =>
  new Date(instant.getTime() + days * 86_400_000);

/** Do primeiro instante do mês local até o primeiro do mês seguinte, que fica de fora. */
export function monthRange(instant: Date): { gte: Date; lt: Date } {
  const start = toLocal(instant).startOf("month");
  return { gte: start.toJSDate(), lt: start.plus({ months: 1 }).toJSDate() };
}

/** Coluna DATE: o Prisma lê e grava como meia-noite UTC. */
export const toDateColumn = (date: string): Date => new Date(`${date}T00:00:00Z`);
export const fromDateColumn = (value: Date): string => value.toISOString().slice(0, 10);
