import type { Shop } from "./contracts";
import type { PrismaClient } from "./db";

/** Os dados da oficina ficam em uma linha só, criada pelo seed. */
export async function readShop(prisma: PrismaClient): Promise<Shop> {
  const shop = await prisma.shop.findUnique({
    where: { id: 1 },
    select: { name: true, address: true, phone: true },
  });
  if (!shop) throw new Error("Dados da oficina não encontrados. Rode npm run db:seed.");
  return shop;
}
