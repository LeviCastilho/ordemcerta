import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  actAs,
  cleanDatabase,
  createOrder,
  createTestApp,
  createVehicle,
  NOW,
  part,
  prisma,
  type Person,
} from "./helpers";

const DAY = 86_400_000;
let clock = NOW;
const app = createTestApp({ now: () => clock });
let attendant: Person;

beforeEach(async () => {
  clock = NOW;
  await cleanDatabase();
  attendant = await actAs(app, "ATTENDANT", { name: "Davi Balcão" });
});

const newLink = async (orderId: number, days = 15): Promise<string> =>
  (await attendant.post(`/orders/${orderId}/link`, { days })).body.token;

const open = (token: string) => app.get(`/api/public/orders/${token}`);

const answer = (token: string, data = {}) =>
  app
    .post(`/api/public/orders/${token}/decision`)
    .send({ decision: "APPROVED", name: "Marina Alves", quoteVersion: 1, ...data });

async function sentOrder(data = {}) {
  const order = await createOrder({
    status: "AWAITING_APPROVAL",
    validUntil: new Date("2026-03-17T00:00:00Z"),
    ...data,
  });
  return { ...order, token: await newLink(order.id) };
}

const orderOf = (id: number) => prisma.serviceOrder.findUniqueOrThrow({ where: { id } });

describe("pedir aprovação", () => {
  const request = (id: number, data = {}) =>
    attendant.post(`/orders/${id}/approval-request`, {
      validUntil: "2026-03-20",
      days: 5,
      ...data,
    });

  it("muda o status, grava a validade e gera o link de uma vez", async () => {
    const { id } = await createOrder();
    const response = await request(id);
    expect(response.status).toBe(201);
    expect(response.body.expiresAt).toBe(new Date(+NOW + 5 * DAY).toISOString());
    expect((await open(response.body.token)).body).toMatchObject({
      status: "AWAITING_APPROVAL",
      validUntil: "2026-03-20",
      canDecide: true,
    });
    const { history } = (await attendant.get(`/orders/${id}`)).body;
    expect(history.map(({ action }: { action: string }) => action)).toEqual([
      "LINK_CREATED",
      "STATUS_CHANGED",
    ]);
  });

  it("se uma parte não vale, nada muda", async () => {
    const { id } = await createOrder();
    const token = await newLink(id);
    const response = await request(id, { validUntil: "2026-03-09" });
    expect(response.status).toBe(422);
    expect(response.body.error.fields).toHaveProperty("validUntil");
    expect(await orderOf(id)).toMatchObject({ status: "DRAFT", validUntil: null });
    expect((await open(token)).status).toBe(200);
    expect((await attendant.get(`/orders/${id}`)).body.history).toHaveLength(1);
  });

  it("não vale para ordem sem item nem para a que já saiu do rascunho", async () => {
    const empty = await createOrder({ items: [] });
    expect((await request(empty.id)).body.error.code).toBe("NO_ITEMS");
    const { id } = await sentOrder();
    expect((await request(id)).body.error.code).toBe("INVALID_STATUS");
  });
});

describe("o que o cliente vê", () => {
  it("status, itens, total e validade, sem nada interno", async () => {
    const vehicle = await createVehicle({
      name: "Cliente Secreta",
      phone: "5511987651234",
      plate: "XQA4B17",
    });
    const { token } = await sentOrder({
      vehicleId: vehicle.id,
      diagnosis: "Anotação interna do mecânico",
      items: [part({ unitPriceCents: 10_000, unitCostCents: 43_217 })],
    });
    const { status, body, text, headers } = await open(token);
    expect(status).toBe(200);
    expect(body).toMatchObject({
      status: "AWAITING_APPROVAL",
      vehicle: { plate: "XQA4B17" },
      items: [{ description: "Pastilha de freio", totalCents: 10_000 }],
      totals: { totalCents: 10_000 },
      validUntil: "2026-03-17",
      canDecide: true,
      quoteExpired: false,
      shop: { name: "Oficina de teste" },
      isDemo: false,
    });
    expect(text).not.toMatch(/cost|margin|43217|Cliente Secreta|987651234|Anotação interna/i);
    expect(headers["cache-control"]).toContain("no-store");
  });

  it("em rascunho, só que a oficina ainda está montando o orçamento", async () => {
    const { id } = await createOrder();
    const { body } = await open(await newLink(id));
    expect(body).toMatchObject({ status: "DRAFT", items: [], totals: null, canDecide: false });
  });
});

describe("token", () => {
  it("o banco guarda só o hash", async () => {
    const { token } = await sentOrder();
    expect(token).toMatch(/^[\w-]{43}$/);
    const link = await prisma.publicLink.findFirstOrThrow();
    expect(link.tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(link)).not.toContain(token);
  });

  it("errado responde 404, e o número da ordem não serve de endereço", async () => {
    const { id, token } = await sentOrder();
    const changed = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
    for (const wrong of [changed, token.slice(0, 20), String(id), "x"]) {
      expect((await open(wrong)).status).toBe(404);
      expect((await answer(wrong)).status).toBe(404);
    }
    expect((await orderOf(id)).status).toBe("AWAITING_APPROVAL");
  });

  it("vencido responde 410 e não aprova", async () => {
    const { id, token } = await sentOrder();
    clock = new Date(+NOW + 15 * DAY - 1);
    expect((await open(token)).status).toBe(200);
    clock = new Date(+NOW + 15 * DAY);
    const response = await open(token);
    expect(response.status).toBe(410);
    expect(response.body.error.code).toBe("LINK_EXPIRED");
    expect((await answer(token)).status).toBe(410);
    expect((await orderOf(id)).status).toBe("AWAITING_APPROVAL");
  });

  it("revogado responde 410 e não aprova", async () => {
    const { id, token } = await sentOrder();
    expect((await attendant.delete(`/orders/${id}/link`)).status).toBe(204);
    const response = await open(token);
    expect(response.status).toBe(410);
    expect(response.body.error.code).toBe("LINK_REVOKED");
    expect((await answer(token)).status).toBe(410);
    expect((await orderOf(id)).status).toBe("AWAITING_APPROVAL");
    expect((await attendant.delete(`/orders/${id}/link`)).status).toBe(404);
  });

  it("gerar outro corta o anterior", async () => {
    const { id, token } = await sentOrder();
    const second = await newLink(id);
    expect((await open(token)).status).toBe(410);
    expect((await open(second)).status).toBe(200);

    // Dois pedidos ao mesmo tempo também deixam só um link valendo.
    await Promise.all([newLink(id), newLink(id), newLink(id)]);
    expect(await prisma.publicLink.count({ where: { orderId: id, revokedAt: null } })).toBe(1);
  });

  it("no painel aparece quem gerou e até quando vale, nunca o token", async () => {
    const { id, token } = await sentOrder();
    const { body, text } = await attendant.get(`/orders/${id}`);
    expect(body.link).toEqual({
      expiresAt: new Date(+NOW + 15 * DAY).toISOString(),
      createdBy: "Davi Balcão",
    });
    expect(text).not.toContain(token);
  });

  it("depois de muitas consultas seguidas, espera", async () => {
    const limited = createTestApp({ limits: { page: 3, photos: 1 } });
    const request = () => limited.get("/api/public/orders/qualquer");
    for (let count = 0; count < 3; count++) expect((await request()).status).toBe(404);
    expect((await request()).status).toBe(429);
    // Responder o orçamento conta no mesmo limite.
    expect((await limited.post("/api/public/orders/qualquer/decision").send({})).status).toBe(429);
  });
});

describe("aprovação", () => {
  it("registra nome, data, hora e o total aprovado", async () => {
    const { id, token } = await sentOrder({ items: [part({ unitPriceCents: 25_000 })] });
    const response = await answer(token, { name: "  Marina Alves " });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: "APPROVED",
      canDecide: false,
      decision: { kind: "APPROVED", name: "Marina Alves", at: NOW.toISOString() },
    });
    const { body } = await attendant.get(`/orders/${id}`);
    expect(body.history[0]).toMatchObject({
      action: "APPROVED",
      actor: "Marina Alves",
      byCustomer: true,
      details: { totalCents: 25_000 },
    });
  });

  it("exige o nome", async () => {
    const { id, token } = await sentOrder();
    for (const name of [undefined, "", "  ", "Jo"]) {
      const response = await answer(token, { name });
      expect(response.status).toBe(422);
      expect(response.body.error.fields).toHaveProperty("name");
    }
    expect((await orderOf(id)).decision).toBeNull();
  });

  it("vale uma vez só", async () => {
    const { id, token } = await sentOrder();
    await answer(token);
    const second = await answer(token, { name: "Outra Pessoa" });
    expect(second.status).toBe(409);
    expect(second.body.error.message).toBe("Este orçamento já foi aprovado por Marina Alves.");
    expect((await answer(token, { decision: "REFUSED" })).status).toBe(409);
    expect((await orderOf(id)).decidedBy).toBe("Marina Alves");
  });

  it("vale uma vez só mesmo com vários toques ao mesmo tempo", async () => {
    const { id, token } = await sentOrder();
    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        answer(token, {
          name: `Pessoa ${index}`,
          decision: index % 2 ? "APPROVED" : "REFUSED",
        }),
      ),
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([
      200, 409, 409, 409, 409, 409, 409, 409,
    ]);
    const answers = await prisma.auditLog.findMany({
      where: { orderId: id, action: { in: ["APPROVED", "REFUSED"] } },
    });
    expect(answers).toHaveLength(1);
    expect((await orderOf(id)).decidedBy).toBe(answers[0]!.actorName);
  });

  it("não aprova um orçamento diferente do que estava na tela", async () => {
    const { id, token, items } = await sentOrder();
    const { quoteVersion } = (await open(token)).body;
    await attendant.put(`/orders/${id}/items/${items[0]!.id}`, part({ unitPriceCents: 999_900 }));

    const response = await answer(token, { quoteVersion });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("QUOTE_CHANGED");
    expect((await orderOf(id)).status).toBe("AWAITING_APPROVAL");

    const latest = (await open(token)).body;
    expect(latest.totals.totalCents).toBe(999_900);
    expect((await answer(token, { quoteVersion: latest.quoteVersion })).status).toBe(200);
  });

  it("cliente aprovando e balcão mudando o preço ao mesmo tempo: só um passa", async () => {
    for (let round = 0; round < 5; round++) {
      const { id, token, items } = await sentOrder({ items: [part({ unitPriceCents: 10_000 })] });
      const [approval, change] = await Promise.all([
        answer(token),
        attendant.put(`/orders/${id}/items/${items[0]!.id}`, part({ unitPriceCents: 90_000 })),
      ]);
      const order = await prisma.serviceOrder.findUniqueOrThrow({
        where: { id },
        include: { items: true },
      });
      if (approval.status === 200) {
        expect(change.status).toBe(409);
        expect(order.items[0]!.unitPriceCents).toBe(10_000);
      } else {
        expect(approval.body.error.code).toBe("QUOTE_CHANGED");
        expect(change.status).toBe(204);
        expect(order.status).toBe("AWAITING_APPROVAL");
      }
    }
  });

  it("com o orçamento vencido, recusa a aprovação e aceita a recusa", async () => {
    const { token } = await sentOrder();
    // Último minuto do dia 17 em São Paulo, e o primeiro do dia 18.
    clock = new Date("2026-03-18T02:59:00Z");
    expect((await open(token)).body.quoteExpired).toBe(false);
    clock = new Date("2026-03-18T03:00:00Z");
    expect((await open(token)).body.quoteExpired).toBe(true);
    expect((await answer(token)).body.error.code).toBe("QUOTE_EXPIRED");
    expect((await answer(token, { decision: "REFUSED" })).status).toBe(200);
  });
});

describe("recusa", () => {
  it("devolve a ordem para rascunho, com quem recusou", async () => {
    const { id, token } = await sentOrder();
    const response = await answer(token, { decision: "REFUSED" });
    expect(response.body).toMatchObject({
      status: "DRAFT",
      items: [],
      decision: { kind: "REFUSED", name: "Marina Alves" },
    });
    const { body } = await attendant.get(`/orders/${id}`);
    expect(body.allowed.items).toBe(true);
    expect(body.decision).toMatchObject({ kind: "REFUSED", name: "Marina Alves" });
  });

  it("enviar de novo pede uma resposta nova", async () => {
    const { id, token } = await sentOrder();
    await answer(token, { decision: "REFUSED" });
    await attendant.put(`/orders/${id}/status`, { status: "AWAITING_APPROVAL" });
    expect((await open(token)).body).toMatchObject({ canDecide: true, decision: null });
    expect((await answer(token)).status).toBe(200);
  });
});
