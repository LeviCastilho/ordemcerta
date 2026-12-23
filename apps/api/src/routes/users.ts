import { Router } from "express";
import { z } from "zod";
import type { User } from "../contracts";
import type { PrismaClient } from "../db";
import { conflict, forbidden, notFound } from "../errors";
import { hashPassword } from "../password";
import { CLOSED_STATUSES } from "../status";
import * as v from "../validation";
import { assertEmailFree } from "./auth";

const userSchema = z.object({
  name: v.text("o nome", 2, 80),
  email: v.email,
  role: z.enum(["OWNER", "ATTENDANT", "MECHANIC"], "Escolha o cargo."),
  active: z.boolean().default(true),
  password: v.newPassword.optional(),
});
const newUserSchema = userSchema.extend({ password: v.newPassword });

const select = { id: true, name: true, email: true, role: true, isDemo: true, active: true };

export function userRoutes(prisma: PrismaClient): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    const users = await prisma.user.findMany({ select, orderBy: { id: "asc" } });
    res.json(users satisfies User[]);
  });

  router.post("/", async (req, res) => {
    const { password, ...input } = v.parse(newUserSchema, req.body);
    await assertEmailFree(prisma, input.email);
    const user = await prisma.user.create({
      data: {
        ...input,
        passwordHash: await hashPassword(password),
        // Conta criada por uma conta pública também é de demonstração.
        isDemo: res.locals.user.isDemo,
      },
      select,
    });
    res.status(201).json(user);
  });

  router.put("/:id", async (req, res) => {
    const id = v.readId(req, "Usuário não encontrado.");
    const current = await prisma.user.findUnique({ where: { id } });
    if (!current) throw notFound("Usuário não encontrado.");
    // Vale também por aqui: senão bastaria entrar como dono para trocar a senha pública.
    if (current.isDemo) throw forbidden("Conta de demonstração não pode ser alterada.");

    const { password, ...input } = v.parse(userSchema, req.body);
    if (id === res.locals.user.id && (input.role !== "OWNER" || !input.active)) {
      throw conflict("OWN_ACCESS", "Você não pode tirar o seu próprio acesso de dono.");
    }
    if (current.role === "MECHANIC" && (input.role !== "MECHANIC" || !input.active)) {
      const open = await prisma.serviceOrder.count({
        where: { mechanicId: id, status: { notIn: CLOSED_STATUSES } },
      });
      if (open > 0) {
        throw conflict(
          "HAS_ORDERS",
          `${current.name} ainda tem ${open === 1 ? "1 ordem aberta" : `${open} ordens abertas`}. Passe para outro mecânico antes.`,
        );
      }
    }
    await assertEmailFree(prisma, input.email, id);

    const passwordHash = password && (await hashPassword(password));
    const user = await prisma.user.update({
      where: { id },
      data: {
        ...input,
        ...(passwordHash && { passwordHash, sessionVersion: { increment: 1 } }),
      },
      select,
    });
    res.json(user);
  });

  return router;
}
