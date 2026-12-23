import { Router } from "express";
import type { Dashboard, OrderStatus } from "../contracts";
import type { PrismaClient } from "../db";
import { totalsOf } from "../money";
import { isClosed } from "../status";
import { monthRange } from "../time";

export function dashboardRoutes(prisma: PrismaClient, now: () => Date): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    const [groups, delivered] = await Promise.all([
      prisma.serviceOrder.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.serviceOrder.findMany({
        where: { status: "DELIVERED", deliveredAt: monthRange(now()) },
        select: { items: true },
      }),
    ]);
    const count = (matches: (status: OrderStatus) => boolean) =>
      groups
        .filter(({ status }) => matches(status))
        .reduce((total, { _count }) => total + _count._all, 0);

    res.json({
      open: count((status) => !isClosed(status)),
      awaitingApproval: count((status) => status === "AWAITING_APPROVAL"),
      ready: count((status) => status === "READY"),
      delivered: delivered.length,
      revenueCents: delivered.reduce((total, { items }) => total + totalsOf(items).totalCents, 0),
    } satisfies Dashboard);
  });

  return router;
}
