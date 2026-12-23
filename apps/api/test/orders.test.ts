import { beforeEach, describe, expect, it } from "vitest";
import {
  actAs,
  cleanDatabase,
  createOrder,
  createTestApp,
  createVehicle,
  part,
  prisma,
  type Person,
} from "./helpers";

const app = createTestApp();
let owner: Person;
let attendant: Person;
let mechanic: Person;

beforeEach(async () => {
  await cleanDatabase();
  owner = await actAs(app, "OWNER", { name: "Iara Dona" });
  attendant = await actAs(app, "ATTENDANT", { name: "Davi Balcão" });
  mechanic = await actAs(app, "MECHANIC", { name: "Tonho Mecânico" });
});

const detail = async (id: number, person = owner) => (await person.get(`/orders/${id}`)).body;

describe("abrir a ordem", () => {
  it("começa em rascunho, com número de talão e quem abriu no histórico", async () => {
    const vehicle = await createVehicle();
    const response = await attendant.post("/orders", {
      vehicleId: vehicle.id,
      mileageKm: 87_500,
      complaint: "  Barulho na roda dianteira  ",
      diagnosis: "Rolamento com folga",
      mechanicId: mechanic.id,
    });
    expect(response.status).toBe(201);
    expect(response.body.id).toBeGreaterThan(1000);

    const order = await detail(response.body.id);
    expect(order).toMatchObject({
      status: "DRAFT",
      mileageKm: 87_500,
      complaint: "Barulho na roda dianteira",
      diagnosis: "Rolamento com folga",
      mechanic: { name: "Tonho Mecânico" },
      items: [],
      totals: { totalCents: 0 },
    });
    expect(order.history).toMatchObject([{ action: "CREATED", actor: "Davi Balcão" }]);
  });

  it("aponta cada campo inválido", async () => {
    const response = await attendant.post("/orders", { mileageKm: -1, complaint: " " });
    expect(response.status).toBe(422);
    expect(Object.keys(response.body.error.fields).sort()).toEqual([
      "complaint",
      "mileageKm",
      "vehicleId",
    ]);
  });

  it("recusa veículo que não existe e mecânico que não é mecânico ou saiu", async () => {
    const vehicle = await createVehicle();
    const gone = await actAs(app, "MECHANIC");
    await prisma.user.update({ where: { id: gone.id }, data: { active: false } });
    const send = (data: object) =>
      attendant.post("/orders", {
        vehicleId: vehicle.id,
        mileageKm: 1,
        complaint: "Teste",
        ...data,
      });

    expect((await send({ vehicleId: 999_999 })).body.error.fields).toHaveProperty("vehicleId");
    for (const mechanicId of [attendant.id, gone.id, 999_999]) {
      expect((await send({ mechanicId })).body.error.fields).toHaveProperty("mechanicId");
    }
  });

  it("trocar o mecânico fica no histórico", async () => {
    const { id } = await createOrder();
    const data = { mileageKm: 50_000, complaint: "Barulho ao frear" };
    await attendant.put(`/orders/${id}`, { ...data, mechanicId: mechanic.id });
    await attendant.put(`/orders/${id}`, { ...data, mechanicId: mechanic.id });
    await attendant.put(`/orders/${id}`, { ...data, mechanicId: null });
    expect((await detail(id)).history).toMatchObject([
      { details: { fromMechanic: "Tonho Mecânico", toMechanic: null } },
      { details: { fromMechanic: null, toMechanic: "Tonho Mecânico" } },
    ]);
  });
});

describe("itens e total", () => {
  it("o total sai do servidor, mesmo que a tela mande outro", async () => {
    const { id } = await createOrder({ items: [] });
    const add = (data: object) => attendant.post(`/orders/${id}/items`, part(data));
    await add({ quantityHundredths: 200, unitPriceCents: 18_990, discountCents: 1_980 });
    await add({
      kind: "LABOR",
      description: "Troca das pastilhas",
      quantityHundredths: 150,
      unitPriceCents: 12_000,
      totalCents: 1,
    });

    const order = await detail(id, attendant);
    expect(order.items.map(({ totalCents }: { totalCents: number }) => totalCents)).toEqual([
      36_000, 18_000,
    ]);
    expect(order.totals).toEqual({
      partsCents: 36_000,
      laborCents: 18_000,
      discountCents: 1_980,
      totalCents: 54_000,
    });
  });

  it.each([
    ["quantidade zero", { quantityHundredths: 0 }, "quantityHundredths"],
    ["três casas na quantidade", { quantityHundredths: 150.5 }, "quantityHundredths"],
    ["preço negativo", { unitPriceCents: -100 }, "unitPriceCents"],
    ["preço com fração de centavo", { unitPriceCents: 10.5 }, "unitPriceCents"],
    ["desconto maior que o item", { unitPriceCents: 1_000, discountCents: 1_001 }, "discountCents"],
    ["sem descrição", { description: "" }, "description"],
  ])("recusa %s", async (_name, data, field) => {
    const { id } = await createOrder({ items: [] });
    const response = await attendant.post(`/orders/${id}/items`, part(data));
    expect(response.status).toBe(422);
    expect(response.body.error.fields).toHaveProperty(field);
    expect(await prisma.serviceOrderItem.count()).toBe(0);
  });

  it("não alcança item de outra ordem", async () => {
    const [mine, other] = [await createOrder(), await createOrder()];
    const path = `/orders/${mine.id}/items/${other.items[0]!.id}`;
    expect((await attendant.put(path, part())).status).toBe(404);
    expect((await attendant.delete(path)).status).toBe(404);
  });

  it("o histórico guarda como o item era e como ficou", async () => {
    const { id, items } = await createOrder({ items: [part({ unitPriceCents: 10_000 })] });
    const path = `/orders/${id}/items/${items[0]!.id}`;
    await attendant.put(path, part({ unitPriceCents: 12_000 }));
    await attendant.put(path, part({ unitPriceCents: 12_000 }));
    await owner.delete(path);
    expect((await detail(id)).history).toMatchObject([
      { action: "ITEM_REMOVED", actor: "Iara Dona", details: { item: { unitPriceCents: 12_000 } } },
      {
        action: "ITEM_CHANGED",
        actor: "Davi Balcão",
        details: { before: { unitPriceCents: 10_000 }, item: { unitPriceCents: 12_000 } },
      },
    ]);
  });
});

describe("depois de aprovado", () => {
  const approved = () =>
    createOrder({
      status: "APPROVED",
      decision: "APPROVED",
      decidedBy: "Marina",
      decidedAt: new Date(),
    });

  it("os itens não mudam", async () => {
    const { id, items } = await approved();
    const path = `/orders/${id}/items`;
    const responses = await Promise.all([
      attendant.post(path, part()),
      attendant.put(`${path}/${items[0]!.id}`, part({ unitPriceCents: 1 })),
      attendant.delete(`${path}/${items[0]!.id}`),
      attendant.put(`/orders/${id}/validity`, { validUntil: "2026-04-01" }),
    ]);
    for (const { status, body } of responses) {
      expect(status).toBe(409);
      expect(body.error.code).toBe("ITEMS_LOCKED");
    }
    expect((await detail(id)).items).toHaveLength(1);
  });

  it("voltar para aguardando aprovação libera os itens e apaga a resposta antiga", async () => {
    const { id } = await approved();
    await attendant.put(`/orders/${id}/status`, { status: "AWAITING_APPROVAL" });
    expect((await detail(id)).decision).toBeNull();
    expect((await attendant.post(`/orders/${id}/items`, part())).status).toBe(201);
  });

  it("o dono ainda completa o custo, sem mexer no que o cliente aprovou", async () => {
    const { id, items } = await approved();
    const path = `/orders/${id}/items/${items[0]!.id}`;
    expect((await owner.put(path, part({ unitCostCents: 5_000 }))).status).toBe(204);
    const changesBoth = part({ unitCostCents: 5_000, unitPriceCents: 1 });
    expect((await owner.put(path, changesBoth)).status).toBe(409);

    const order = await detail(id);
    expect(order.margin).toMatchObject({ costCents: 5_000, itemsWithoutCost: 0 });
    expect(order.history).toMatchObject([{ action: "COST_CHANGED" }]);
  });
});

it("o orçamento que está com o cliente nunca fica vazio", async () => {
  const { id, items } = await createOrder({ status: "AWAITING_APPROVAL" });
  const path = `/orders/${id}/items/${items[0]!.id}`;
  const response = await attendant.delete(path);
  expect(response.body.error.code).toBe("LAST_ITEM");
  await attendant.put(`/orders/${id}/status`, { status: "DRAFT" });
  expect((await attendant.delete(path)).status).toBe(204);
});

describe("lista de ordens", () => {
  const list = async (query: object = {}, person = attendant) => {
    const { body } = await person.get("/orders", query);
    return body.items.map(({ id }: { id: number }) => id);
  };

  it("filtra por status, mecânico e busca", async () => {
    const vehicle = await createVehicle({
      plate: "XYZ9A87",
      name: "João Conceição",
      phone: "5511987654321",
    });
    const brakes = await createOrder({ vehicleId: vehicle.id, mechanicId: mechanic.id });
    const ready = await createOrder({ status: "READY" });
    const delivered = await createOrder({ status: "DELIVERED" });

    expect(await list()).toEqual([delivered.id, ready.id, brakes.id]);
    expect(await list({ status: "OPEN" })).toEqual([ready.id, brakes.id]);
    expect(await list({ status: "DELIVERED" })).toEqual([delivered.id]);
    expect(await list({ mechanicId: mechanic.id })).toEqual([brakes.id]);
    for (const q of ["xyz-9a87", "9a87", "joao conc", "(11) 98765-4321", String(brakes.id)]) {
      expect(await list({ q }), q).toEqual([brakes.id]);
    }
    expect(await list({ q: "nada disso" })).toEqual([]);
    expect(await list({ q: "joao", status: "READY" })).toEqual([]);
  });

  it("curinga digitado na busca não traz tudo", async () => {
    await createOrder();
    expect(await list({ q: "%%" })).toHaveLength(1);
    expect(await list({ q: "c%e" })).toEqual([]);
    expect(await list({ q: "_____" })).toHaveLength(1);
    expect(await list({ q: "c_iente" })).toEqual([]);
  });

  it("divide em páginas", async () => {
    const vehicle = await createVehicle();
    for (let count = 0; count < 21; count++) await createOrder({ vehicleId: vehicle.id });
    const first = await attendant.get("/orders");
    const second = await attendant.get("/orders", { page: 2 });
    expect(first.body).toMatchObject({ total: 21, page: 1, pageSize: 20 });
    expect(first.body.items).toHaveLength(20);
    expect(second.body.items).toHaveLength(1);
  });
});
