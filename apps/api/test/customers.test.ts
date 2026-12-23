import { beforeEach, describe, expect, it } from "vitest";
import {
  actAs,
  cleanDatabase,
  createOrder,
  createTestApp,
  createVehicle,
  prisma,
  type Person,
} from "./helpers";

const app = createTestApp();
let attendant: Person;

beforeEach(async () => {
  await cleanDatabase();
  attendant = await actAs(app, "ATTENDANT");
});

const vehicle = (data = {}) => ({
  plate: "abc-1d23",
  make: "Fiat",
  model: "Uno",
  year: 2012,
  color: "Branco",
  ...data,
});
const customer = (data = {}) => ({
  name: "Marina Alves",
  phone: "(11) 98765-4321",
  vehicle: vehicle(),
  ...data,
});

describe("cadastro", () => {
  it("guarda a placa sem hífen e em maiúsculas, e o telefone só com números", async () => {
    const response = await attendant.post("/customers", customer());
    expect(response.status).toBe(201);
    expect(await prisma.vehicle.findFirst()).toMatchObject({ plate: "ABC1D23" });
    expect(await prisma.customer.findFirst()).toMatchObject({
      phone: "5511987654321",
      email: "",
      note: "",
    });
  });

  it("a mesma placa escrita de outro jeito é recusada, dizendo de quem é", async () => {
    await attendant.post("/customers", customer());
    const again = await attendant.post(
      "/customers",
      customer({ name: "Outra Pessoa", vehicle: vehicle({ plate: "ABC 1D23" }) }),
    );
    expect(again.status).toBe(422);
    expect(again.body.error.fields).toEqual({
      "vehicle.plate": "Esta placa já está cadastrada, em nome de Marina Alves.",
    });
    // Nada pela metade: a segunda pessoa não ficou cadastrada sem o carro.
    expect(await prisma.customer.count()).toBe(1);
  });

  it("dois cadastros da mesma placa ao mesmo tempo: só um entra", async () => {
    const responses = await Promise.all(
      [1, 2, 3, 4].map((index) =>
        attendant.post("/customers", customer({ name: `Nome ${index}` })),
      ),
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 422, 422, 422]);
    expect(await prisma.customer.count()).toBe(1);
  });

  it("aponta cada campo inválido, inclusive os do veículo", async () => {
    const response = await attendant.post("/customers", {
      name: "",
      phone: "123",
      email: "sem-arroba",
      vehicle: vehicle({ plate: "123", year: 1800 }),
    });
    expect(Object.keys(response.body.error.fields).sort()).toEqual([
      "email",
      "name",
      "phone",
      "vehicle.plate",
      "vehicle.year",
    ]);
  });

  it("acrescenta e corrige veículo", async () => {
    const { id, vehicleId } = (await attendant.post("/customers", customer())).body;
    const path = `/customers/${id}/vehicles`;
    expect((await attendant.post(path, vehicle())).body.error.fields).toHaveProperty("plate");
    expect((await attendant.post(path, vehicle({ plate: "XYZ-1234" }))).status).toBe(201);
    // Salvar sem mudar a placa não acusa a própria placa como repetida.
    const fixed = vehicle({ color: "Prata" });
    expect((await attendant.put(`/vehicles/${vehicleId}`, fixed)).status).toBe(204);
    expect((await attendant.get(`/customers/${id}`)).body.vehicles).toMatchObject([
      { plate: "ABC1D23", color: "Prata", orders: [] },
      { plate: "XYZ1234" },
    ]);
  });

  it("o que não existe responde 404", async () => {
    const data = customer();
    expect((await attendant.get("/customers/999999")).status).toBe(404);
    expect((await attendant.put("/customers/999999", data)).status).toBe(404);
    expect((await attendant.post("/customers/999999/vehicles", vehicle())).status).toBe(404);
    expect((await attendant.get("/vehicles/999999")).status).toBe(404);
    expect((await attendant.put("/vehicles/999999", vehicle())).status).toBe(404);
  });
});

describe("busca rápida", () => {
  beforeEach(async () => {
    await createVehicle({ plate: "XQA4B17", name: "João Conceição", phone: "5511987654321" });
    await createVehicle({ plate: "YTR9021", name: "Beatriz Lima", phone: "553233334444" });
  });
  const search = async (q: string) =>
    (await attendant.get("/search", { q })).body.map(
      ({ vehicle: { plate } }: { vehicle: { plate: string } }) => plate,
    );

  it.each([
    ["placa com hífen e minúscula", "ytr-9021", ["YTR9021"]],
    ["pedaço da placa", "4b17", ["XQA4B17"]],
    ["nome sem acento", "joao conc", ["XQA4B17"]],
    ["telefone com máscara", "(11) 98765-4321", ["XQA4B17"]],
    ["fim do telefone", "4444", ["YTR9021"]],
    ["uma letra só", "x", []],
    ["nada parecido", "zebra", []],
    ["curinga", "%%", ["YTR9021", "XQA4B17"]],
  ])("%s", async (_name, query, plates) => {
    expect(await search(query)).toEqual(plates);
  });

  it("mostra a ordem que ainda está aberta", async () => {
    const { id: vehicleId } = await prisma.vehicle.findFirstOrThrow({
      where: { plate: "XQA4B17" },
    });
    await createOrder({ vehicleId, status: "DELIVERED" });
    expect((await attendant.get("/search", { q: "xqa" })).body[0].openOrder).toBeNull();
    const { id } = await createOrder({ vehicleId, status: "READY" });
    const [hit] = (await attendant.get("/search", { q: "xqa" })).body;
    expect(hit).toMatchObject({
      customer: { name: "João Conceição", phone: "5511987654321" },
      openOrder: { id, status: "READY" },
    });
    // A tela de abrir ordem busca o mesmo resumo pelo id.
    expect((await attendant.get(`/vehicles/${vehicleId}`)).body).toEqual(hit);
  });

  it("a lista de clientes usa a mesma busca", async () => {
    const list = async (q: string) =>
      (await attendant.get("/customers", { q })).body.items.map(
        ({ name }: { name: string }) => name,
      );
    expect(await list("")).toEqual(["Beatriz Lima", "João Conceição"]);
    expect(await list("ytr9")).toEqual(["Beatriz Lima"]);
  });
});
