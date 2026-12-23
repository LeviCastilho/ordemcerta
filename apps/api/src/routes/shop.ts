import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../db";
import { invalidField } from "../errors";
import { requireOwner } from "../session";
import { readShop } from "../shop";
import * as v from "../validation";

const shopSchema = z.object({
  name: v.text("o nome da oficina", 2, 80),
  address: v.text("o endereço", 5, 160),
  phone: v.optionalPhone,
});

export function shopRoutes(prisma: PrismaClient): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.json(await readShop(prisma));
  });

  router.put("/", requireOwner, async (req, res) => {
    const data = v.parse(shopSchema, req.body);
    // Senão qualquer visitante da demonstração receberia as mensagens dos outros.
    if (res.locals.user.isDemo && data.phone !== (await readShop(prisma)).phone) {
      throw invalidField("phone", "Conta de demonstração não pode trocar o WhatsApp.");
    }
    await prisma.shop.update({ where: { id: 1 }, data });
    res.json(await readShop(prisma));
  });

  return router;
}
