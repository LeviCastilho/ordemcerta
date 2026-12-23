import type { Prisma } from "./db";
import { normalizePlate } from "./plate";

/** "%" e "_" são curingas do LIKE no MySQL. */
const plain = (query: string) => query.replace(/[%_\\]/g, " ").trim();

/** Busca rápida do balcão: um campo só para placa, nome ou telefone. */
export function vehicleSearch(query: string, { phone = true } = {}): Prisma.VehicleWhereInput {
  const plate = normalizePlate(query);
  const digits = query.replace(/\D/g, "");
  const matches: Prisma.VehicleWhereInput[] = [{ customer: { name: { contains: plain(query) } } }];
  if (plate.length >= 2 && plate.length <= 7) matches.push({ plate: { contains: plate } });
  if (phone && digits.length >= 4) matches.push({ customer: { phone: { contains: digits } } });
  return { OR: matches };
}
