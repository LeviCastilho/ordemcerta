import { inflateSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import {
  actAs,
  cleanDatabase,
  createOrder,
  createTestApp,
  part,
  prisma,
  TODAY,
  type Person,
} from "./helpers";

const app = createTestApp();
let owner: Person;

beforeEach(async () => {
  await cleanDatabase();
  owner = await actAs(app, "OWNER");
});

describe("indicadores", () => {
  it("contam as ordens e somam só as entregues neste mês, no fuso da oficina", async () => {
    const priced = (unitPriceCents: number) => [part({ unitPriceCents })];
    const deliver = (deliveredAt: string, cents: number) =>
      createOrder({
        status: "DELIVERED",
        deliveredAt: new Date(deliveredAt),
        items: priced(cents),
      });
    await createOrder({ status: "DRAFT" });
    await createOrder({ status: "AWAITING_APPROVAL" });
    await createOrder({ status: "AWAITING_APPROVAL" });
    await createOrder({ status: "READY", items: priced(777_777) });
    await createOrder({ status: "CANCELED", items: priced(888_888) });
    // 28 de fevereiro às 23h59 e 1º de março à meia-noite, em São Paulo.
    await deliver("2026-03-01T02:59:59Z", 1_000);
    await deliver("2026-03-01T03:00:00Z", 20_000);
    await deliver("2026-03-10T10:00:00Z", 300_000);

    expect((await owner.get("/dashboard")).body).toEqual({
      open: 4,
      awaitingApproval: 2,
      ready: 1,
      delivered: 2,
      revenueCents: 320_000,
    });
  });

  it("sem nenhuma ordem, tudo é zero", async () => {
    expect((await owner.get("/dashboard")).body).toEqual({
      open: 0,
      awaitingApproval: 0,
      ready: 0,
      delivered: 0,
      revenueCents: 0,
    });
  });
});

describe("orçamento", () => {
  it("leva itens, total, validade e dados da oficina", async () => {
    const { id } = await createOrder({
      validUntil: new Date("2026-03-17T00:00:00Z"),
      items: [
        part({ kind: "LABOR", description: "Troca", unitPriceCents: 8_000 }),
        part({ unitPriceCents: 10_000, discountCents: 500, unitCostCents: 4_000 }),
      ],
    });
    const { body, text } = await owner.get(`/orders/${id}/quote`);
    expect(body).toMatchObject({
      number: id,
      date: TODAY,
      validUntil: "2026-03-17",
      shop: { name: "Oficina de teste", address: "Rua dos Testes, 1" },
      customer: { name: "Cliente de teste" },
      totals: { partsCents: 9_500, laborCents: 8_000, totalCents: 17_500 },
      decision: null,
    });
    // Peças primeiro, seja qual for a ordem em que entraram.
    expect(body.items.map(({ kind }: { kind: string }) => kind)).toEqual(["PART", "LABOR"]);
    // Vai para o cliente: nem para o dono o custo aparece aqui.
    expect(text).not.toMatch(/cost/i);
  });

  const pdf = (id: number) =>
    owner
      .get(`/orders/${id}/quote.pdf`)
      .buffer()
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => done(null, Buffer.concat(chunks)));
      });

  it("sai em PDF e passa para outra página quando precisa", async () => {
    const short = await createOrder();
    const response = await pdf(short.id);
    expect(response.headers).toMatchObject({
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="orcamento-${short.id}.pdf"`,
    });
    const file = response.body as Buffer;
    expect(file.subarray(0, 5).toString()).toBe("%PDF-");
    expect(file.toString("latin1")).toMatch(/\/Type \/Pages\s+\/Count 1\b/);

    const long = await createOrder({ items: Array.from({ length: 60 }, () => part()) });
    const pages = /\/Type \/Pages\s+\/Count (\d+)/.exec(
      ((await pdf(long.id)).body as Buffer).toString("latin1"),
    );
    expect(Number(pages![1])).toBeGreaterThan(1);
  });

  it("o texto copiado do PDF sai inteiro, sem letras emendadas", async () => {
    const { id } = await createOrder({ items: [part({ description: "Fio e fluido finos" })] });
    const file = (await pdf(id)).body as Buffer;
    const maps = file
      .toString("latin1")
      .split("stream\n")
      .flatMap((chunk) => {
        try {
          return inflateSync(Buffer.from(chunk, "latin1")).toString("latin1");
        } catch {
          return [];
        }
      })
      .filter((text) => text.includes("beginbfrange"));
    expect(maps.length).toBeGreaterThan(0);
    // Duas letras no mesmo sinal, como <0066 0069>.
    expect(maps.join()).not.toMatch(/<[0-9a-f]{4} [0-9a-f]{4}>/i);
  });

  it("sem itens não há orçamento", async () => {
    const { id } = await createOrder({ items: [] });
    expect((await owner.get(`/orders/${id}/quote`)).body.error.code).toBe("NO_ITEMS");
    expect((await owner.get(`/orders/${id}/quote.pdf`)).status).toBe(409);
  });

  it("a validade só aceita de hoje em diante", async () => {
    const { id } = await createOrder();
    const set = (validUntil: string) => owner.put(`/orders/${id}/validity`, { validUntil });
    expect((await set("2026-03-09")).body.error.fields).toHaveProperty("validUntil");
    expect((await set("31/12/2026")).status).toBe(422);
    expect((await set(TODAY)).status).toBe(204);
    const { validUntil } = await prisma.serviceOrder.findUniqueOrThrow({ where: { id } });
    expect(validUntil).toEqual(new Date(`${TODAY}T00:00:00Z`));
  });
});
