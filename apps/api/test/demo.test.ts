import { beforeAll, describe, expect, it } from "vitest";
import { openHoursBefore, resetDemo, resetRefusal, seedDemo } from "../prisma/demo";
import type { PublicOrder } from "../src/contracts";
import { STATUS_NAME } from "../src/format";
import { cleanDatabase, createTestApp, files, prisma, storage } from "./helpers";

describe("reset da demonstração", () => {
  const local = "mysql://u:s@127.0.0.1:3309/ordemcerta";

  it("é recusado em produção e em banco que não é local", () => {
    expect(resetRefusal("production", local)).toMatch(/produção/);
    expect(resetRefusal(undefined, "mysql://u:s@banco.exemplo.com:3306/o")).toMatch(/própria/);
    expect(resetRefusal("development", local)).toBeNull();
  });
});

describe("horário de oficina aberta", () => {
  const saoPaulo = (local: string) => new Date(`${local}:00-03:00`);

  it.each([
    ["no mesmo dia", "2026-03-10T15:00", 2, "2026-03-10T13:00"],
    ["passando para a véspera", "2026-03-10T09:00", 3, "2026-03-09T16:00"],
    ["pulando o domingo", "2026-03-09T09:00", 2, "2026-03-07T17:00"],
    ["com a oficina já fechada", "2026-03-10T23:30", 1, "2026-03-10T17:00"],
    ["antes de abrir", "2026-03-10T06:00", 1, "2026-03-09T17:00"],
  ])("volta no tempo %s", (_case, from, hours, expected) => {
    expect(openHoursBefore(saoPaulo(from), hours)).toEqual(saoPaulo(expected));
  });
});

/** O exemplo tem meses de movimento, então criar tudo leva alguns segundos. */
const SEED_TIMEOUT = 90_000;

describe("seed", { timeout: SEED_TIMEOUT }, () => {
  const now = new Date();
  let token: string | null;

  beforeAll(async () => {
    await cleanDatabase();
    token = await seedDemo(prisma, storage, now);
  }, SEED_TIMEOUT);

  const count = () =>
    Promise.all([
      prisma.user.count(),
      prisma.customer.count(),
      prisma.vehicle.count(),
      prisma.serviceOrder.count(),
      prisma.auditLog.count(),
    ]);

  it("tem ordem em todos os status e conta dos 3 cargos", async () => {
    const statuses = await prisma.serviceOrder.groupBy({ by: ["status"] });
    expect(statuses.map(({ status }) => status).sort()).toEqual(Object.keys(STATUS_NAME).sort());
    const roles = await prisma.user.groupBy({ by: ["role"], where: { isDemo: true } });
    expect(roles).toHaveLength(3);
  });

  it("não usa telefone que possa ser de alguém", async () => {
    // O DDD 00 não existe.
    expect(await prisma.customer.count({ where: { phone: { not: { startsWith: "5500" } } } })).toBe(
      0,
    );
  });

  it("conta uma história na ordem certa, que nunca chega ao futuro", async () => {
    const orders = await prisma.serviceOrder.findMany({
      include: { auditLogs: { orderBy: { id: "asc" } } },
    });
    for (const { auditLogs, createdAt } of orders) {
      const times = auditLogs.map((log) => +log.createdAt);
      expect(times).toEqual(times.toSorted((a, b) => a - b));
      expect(times[0]).toBe(+createdAt);
      expect(times.at(-1)).toBeLessThanOrEqual(+now);
    }
  });

  it("entrega o link de um orçamento que o cliente já pode aprovar", async () => {
    const { body } = await createTestApp({ now: () => now }).get(`/api/public/orders/${token}`);
    const order = body as PublicOrder;
    expect(order).toMatchObject({ isDemo: true, canDecide: true, quoteExpired: false });
    expect(order.photos.length).toBeGreaterThan(0);
  });

  it("rodar de novo não muda nada", async () => {
    const before = await count();
    expect(await seedDemo(prisma, storage, now)).toBeNull();
    expect(await count()).toEqual(before);
  });

  it("o reset volta tudo ao começo e apaga as fotos que saíram", async () => {
    const before = await count();
    const oldFiles = [...files.keys()];
    await prisma.auditLog.deleteMany();

    expect(await resetDemo(prisma, storage, now)).not.toBeNull();
    expect(await count()).toEqual(before);
    expect(files.size).toBe(oldFiles.length);
    expect(oldFiles.filter((key) => files.has(key))).toEqual([]);
  });
});
