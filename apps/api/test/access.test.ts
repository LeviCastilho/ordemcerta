import { beforeEach, describe, expect, it } from "vitest";
import {
  actAs,
  cleanDatabase,
  COST,
  createOrder,
  createTestApp,
  createUser,
  createVehicle,
  part,
  PASSWORD,
  PRICE,
  prisma,
  type Person,
} from "./helpers";

const app = createTestApp();
let owner: Person;
let attendant: Person;
let mechanic: Person;

beforeEach(async () => {
  await cleanDatabase();
  owner = await actAs(app, "OWNER");
  attendant = await actAs(app, "ATTENDANT");
  mechanic = await actAs(app, "MECHANIC");
});

describe("contas de demonstração na tela de login", () => {
  const offered = async () => (await app.get("/api/auth/demo-accounts").expect(200)).body;

  it("não oferece nada em uma instalação de verdade", async () => {
    // Nem com o e-mail igual ao da demonstração: a conta é de alguém.
    await createUser("OWNER", { email: "dono@demo.example" });
    expect(await offered()).toEqual([]);
  });

  it("oferece só as que existem, estão ativas e têm senha pública", async () => {
    await createUser("OWNER", { email: "dono@demo.example", isDemo: true });
    await createUser("ATTENDANT", { email: "atendente@demo.example", isDemo: true, active: false });
    await createUser("MECHANIC", { email: "rita@demo.example", isDemo: true });
    expect(await offered()).toEqual([
      { role: "OWNER", email: "dono@demo.example", password: expect.stringMatching(/^demo-/) },
    ]);
  });
});

describe("entrar e sair", () => {
  it("cria cookie que o JavaScript da página não lê", async () => {
    const response = await app
      .post("/api/auth/login")
      .send({ email: owner.email, password: PASSWORD });
    expect(response.status).toBe(200);
    expect(response.body).not.toHaveProperty("passwordHash");
    expect(String(response.headers["set-cookie"])).toMatch(/HttpOnly; SameSite=Lax/);
  });

  it("não diz se o erro foi no e-mail ou na senha", async () => {
    const attempt = (email: string, password: string) =>
      app.post("/api/auth/login").send({ email, password });
    const wrongPassword = await attempt(owner.email, "errada");
    const wrongEmail = await attempt("ninguem@teste.example", PASSWORD);
    expect(wrongPassword.status).toBe(401);
    expect(wrongEmail.body).toEqual(wrongPassword.body);
  });

  it("depois de 10 senhas erradas, espera", async () => {
    const fresh = createTestApp();
    const attempt = () =>
      fresh.post("/api/auth/login").send({ email: "a@teste.example", password: "errada" });
    for (let count = 0; count < 10; count++) expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(429);
  });

  it("sem sessão, com token adulterado ou acesso desativado, responde 401", async () => {
    expect((await app.get("/api/orders")).status).toBe(401);
    const forged = `${owner.cookie.slice(0, -3)}abc`;
    expect((await app.get("/api/orders").set("cookie", forged)).status).toBe(401);
    await prisma.user.update({ where: { id: mechanic.id }, data: { active: false } });
    expect((await mechanic.get("/auth/me")).status).toBe(401);
  });

  it("mudar o cargo vale na hora, sem esperar a pessoa entrar de novo", async () => {
    expect((await attendant.get("/customers")).status).toBe(200);
    await prisma.user.update({ where: { id: attendant.id }, data: { role: "MECHANIC" } });
    expect((await attendant.get("/customers")).status).toBe(403);
  });
});

/** Todos os nomes de campo de uma resposta, em qualquer profundidade. */
const keysOf = (value: unknown): string[] =>
  value && typeof value === "object"
    ? Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)])
    : [];

describe("o que cada cargo recebe da API", () => {
  let orderId: number;
  let itemId: number;
  beforeEach(async () => {
    const vehicle = await createVehicle({ name: "Marina Alves", phone: "5511987654321" });
    const order = await createOrder({
      vehicleId: vehicle.id,
      mechanicId: mechanic.id,
      items: [part({ unitCostCents: COST, discountCents: 1_357 })],
    });
    orderId = order.id;
    itemId = order.items[0]!.id;
    // Mudanças de preço, de custo e uma aprovação, para o histórico ter o que vazar.
    const path = `/orders/${orderId}/items/${itemId}`;
    await owner.put(path, part({ unitCostCents: COST + 1, discountCents: 1_357 }));
    await attendant.put(path, part({ discountCents: 2_468 }));
    await attendant.put(`/orders/${orderId}/status`, { status: "AWAITING_APPROVAL" });
    const { token } = (await attendant.post(`/orders/${orderId}/link`, { days: 5 })).body;
    const { quoteVersion } = (await app.get(`/api/public/orders/${token}`)).body;
    await app
      .post(`/api/public/orders/${token}/decision`)
      .send({ decision: "APPROVED", name: "Marina Alves", quoteVersion });
  });

  it("dono: preço, custo e margem", async () => {
    const { body } = await owner.get(`/orders/${orderId}`);
    expect(body.items[0]).toMatchObject({ unitPriceCents: PRICE, unitCostCents: COST + 1 });
    expect(body.margin).toEqual({
      costCents: COST + 1,
      marginCents: PRICE - 2_468 - COST - 1,
      itemsWithoutCost: 0,
    });
    expect(body.history.map(({ action }: { action: string }) => action)).toContain("COST_CHANGED");
  });

  it("atendente: preço, mas nunca custo nem margem", async () => {
    const customerId = (await prisma.customer.findFirstOrThrow()).id;
    const responses = await Promise.all([
      attendant.get(`/orders/${orderId}`),
      attendant.get("/orders"),
      attendant.get(`/orders/${orderId}/quote`),
      attendant.get(`/customers/${customerId}`),
      attendant.get("/customers"),
      attendant.get("/search", { q: "marina" }),
    ]);
    expect(responses[0]!.body.items[0].unitPriceCents).toBe(PRICE);
    for (const { status, body, text } of responses) {
      expect(status).toBe(200);
      expect(keysOf(body).filter((key) => /cost|margin/i.test(key))).toEqual([]);
      expect(text).not.toMatch(new RegExp(`${COST}|${COST + 1}|COST_CHANGED`));
    }
  });

  it("mecânico: a ordem e os itens, sem nenhum valor nem o contato do cliente", async () => {
    const responses = await Promise.all([
      mechanic.get(`/orders/${orderId}`),
      mechanic.get("/orders"),
    ]);
    expect(responses[0]!.body.items).toEqual([
      { id: itemId, kind: "PART", description: "Pastilha de freio", quantityHundredths: 100 },
    ]);
    expect(responses[0]!.body.customer).toEqual({ name: "Marina Alves" });
    expect(responses[0]!.body.history.length).toBeGreaterThan(3);
    for (const { status, body, text } of responses) {
      expect(status).toBe(200);
      const money = /cents|cost|margin|price|discount|total(?!$)|totals|link$/i;
      expect(keysOf(body).filter((key) => money.test(key))).toEqual([]);
      expect(text).not.toMatch(new RegExp(`${PRICE}|${COST}|1357|2468|987654321|COST_CHANGED`));
    }
  });

  it("atendente que manda custo não grava, e editar o item mantém o do dono", async () => {
    await attendant.put(`/orders/${orderId}/status`, { status: "AWAITING_APPROVAL" });
    const path = `/orders/${orderId}/items`;
    await attendant.put(`${path}/${itemId}`, part({ unitPriceCents: 1_000, unitCostCents: 1 }));
    await attendant.post(path, part({ description: "Fluido", unitCostCents: 1 }));

    const items = await prisma.serviceOrderItem.findMany({ orderBy: { id: "asc" } });
    expect(items).toMatchObject([
      { unitPriceCents: 1_000, unitCostCents: COST + 1 },
      { description: "Fluido", unitCostCents: null },
    ]);
  });
});

describe("rotas fechadas por cargo", () => {
  const officeOnly = [
    ["get", "/mechanics"],
    ["post", "/orders"],
    ["put", "/orders/1"],
    ["post", "/orders/1/items"],
    ["put", "/orders/1/items/1"],
    ["delete", "/orders/1/items/1"],
    ["put", "/orders/1/validity"],
    ["post", "/orders/1/approval-request"],
    ["post", "/orders/1/link"],
    ["delete", "/orders/1/link"],
    ["get", "/orders/1/quote"],
    ["get", "/orders/1/quote.pdf"],
    ["put", "/orders/1/photos/1"],
    ["get", "/search"],
    ["get", "/customers"],
    ["get", "/customers/1"],
    ["post", "/customers"],
    ["put", "/customers/1"],
    ["post", "/customers/1/vehicles"],
    ["get", "/vehicles/1"],
    ["put", "/vehicles/1"],
    ["get", "/shop"],
  ] as const;
  const ownerOnly = [
    ["put", "/shop"],
    ["get", "/dashboard"],
    ["get", "/users"],
    ["post", "/users"],
    ["put", "/users/1"],
  ] as const;

  it.each([...officeOnly, ...ownerOnly])("mecânico não entra: %s %s", async (method, path) => {
    expect((await mechanic[method](path)).status).toBe(403);
    expect((await app[method](`/api${path}`)).status).toBe(401);
  });

  it.each(ownerOnly)("atendente não entra: %s %s", async (method, path) => {
    expect((await attendant[method](path)).status).toBe(403);
  });

  it.each(officeOnly)("atendente entra: %s %s", async (method, path) => {
    expect((await attendant[method](path)).status).not.toBe(403);
  });
});

describe("o mecânico só alcança as próprias ordens", () => {
  it("na lista, mesmo filtrando por outro", async () => {
    const other = await actAs(app, "MECHANIC");
    const mine = await createOrder({ mechanicId: mechanic.id });
    await createOrder({ mechanicId: other.id });
    await createOrder();
    const ids = async (query = {}) =>
      (await mechanic.get("/orders", query)).body.items.map(({ id }: { id: number }) => id);
    expect(await ids()).toEqual([mine.id]);
    expect(await ids({ mechanicId: other.id })).toEqual([]);
  });

  it("procurar pelo telefone não confirma o contato do cliente", async () => {
    const vehicle = await createVehicle({ phone: "5511987654321" });
    await createOrder({ vehicleId: vehicle.id, mechanicId: mechanic.id });
    const search = async (person: Person) =>
      (await person.get("/orders", { q: "98765-4321" })).body.total;
    expect(await search(attendant)).toBe(1);
    expect(await search(mechanic)).toBe(0);
  });

  it("a ordem de outro responde igual a uma que não existe", async () => {
    const { id } = await createOrder({ status: "APPROVED" });
    const attempts = (orderId: number) =>
      Promise.all([
        mechanic.get(`/orders/${orderId}`),
        mechanic.put(`/orders/${orderId}/status`, { status: "IN_PROGRESS" }),
        mechanic.put(`/orders/${orderId}/diagnosis`, { diagnosis: "Teste" }),
        mechanic.post(`/orders/${orderId}/photos`),
        mechanic.delete(`/orders/${orderId}/photos/1`),
      ]);
    const [other, missing] = [await attempts(id), await attempts(999_999)];
    expect(other.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404]);
    expect(other.map(({ body }) => body)).toEqual(missing.map(({ body }) => body));
  });

  it("escreve o diagnóstico da própria ordem", async () => {
    const { id } = await createOrder({ status: "IN_PROGRESS", mechanicId: mechanic.id });
    await mechanic.put(`/orders/${id}/diagnosis`, { diagnosis: "Pastilha no ferro" });
    expect((await attendant.get(`/orders/${id}`)).body.diagnosis).toBe("Pastilha no ferro");
  });
});

describe("contas públicas de demonstração", () => {
  let demo: Person;
  beforeEach(async () => {
    demo = await actAs(app, "OWNER", { isDemo: true });
  });

  it("não trocam o próprio e-mail nem a senha", async () => {
    const response = await demo.put("/account", {
      email: "novo@teste.example",
      currentPassword: PASSWORD,
      newPassword: "outra-senha-1",
    });
    expect(response.status).toBe(403);
  });

  it("nem por fora, pela tela de usuários", async () => {
    const response = await owner.put(`/users/${demo.id}`, {
      name: "X Y",
      email: "novo@teste.example",
      role: "OWNER",
      password: "outra-senha-1",
    });
    expect(response.status).toBe(403);
  });

  it("não trocam o WhatsApp da oficina, e quem elas criam também é de demonstração", async () => {
    const { body: shop } = await demo.get("/shop");
    expect((await demo.put("/shop", { ...shop, phone: "(11) 90000-0000" })).status).toBe(422);
    expect((await demo.put("/shop", { ...shop, name: "Outro nome" })).status).toBe(200);

    const created = await demo.post("/users", {
      name: "Nova",
      email: "nova@teste.example",
      role: "ATTENDANT",
      password: "senha-de-teste-1",
    });
    expect(created.body.isDemo).toBe(true);
  });
});

describe("usuários", () => {
  const data = { name: "Rita", email: "rita@teste.example", role: "MECHANIC", active: true };

  it("mecânico com ordem aberta não é desativado nem muda de cargo", async () => {
    const { id } = await createUser("MECHANIC", { name: "Rita" });
    const order = await createOrder({ mechanicId: id, status: "IN_PROGRESS" });
    const refused = await owner.put(`/users/${id}`, { ...data, active: false });
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toContain("Rita ainda tem 1 ordem aberta.");
    expect((await owner.put(`/users/${id}`, { ...data, role: "ATTENDANT" })).status).toBe(409);

    await prisma.serviceOrder.update({ where: { id: order.id }, data: { status: "DELIVERED" } });
    expect((await owner.put(`/users/${id}`, { ...data, active: false })).status).toBe(200);
  });

  it("o dono não tira o próprio acesso", async () => {
    const own = { name: "Dona", email: owner.email, role: "OWNER", active: true };
    expect((await owner.put(`/users/${owner.id}`, { ...own, active: false })).status).toBe(409);
    expect((await owner.put(`/users/${owner.id}`, { ...own, role: "ATTENDANT" })).status).toBe(409);
  });

  it("acesso novo aponta de uma vez tudo o que falta", async () => {
    const response = await owner.post("/users", { role: "MECHANIC" });
    expect(Object.keys(response.body.error.fields)).toEqual(["name", "email", "password"]);
  });

  it("e-mail repetido aponta o campo", async () => {
    const response = await owner.post("/users", {
      ...data,
      email: attendant.email,
      password: "senha-de-teste-1",
    });
    expect(response.body.error.fields).toHaveProperty("email");
  });

  it("trocar a senha derruba as outras sessões e mantém a atual", async () => {
    const elsewhere = await app
      .post("/api/auth/login")
      .send({ email: attendant.email, password: PASSWORD });
    const [other] = elsewhere.headers["set-cookie"] as unknown as string[];
    const change = (currentPassword: string) =>
      attendant.put("/account", {
        email: attendant.email,
        currentPassword,
        newPassword: "senha-nova-123",
      });
    expect((await change("errada")).body.error.fields).toHaveProperty("currentPassword");

    const response = await change(PASSWORD);
    expect(response.status).toBe(200);
    const [renewed] = response.headers["set-cookie"] as unknown as string[];
    expect((await app.get("/api/auth/me").set("cookie", renewed!)).status).toBe(200);
    expect((await app.get("/api/auth/me").set("cookie", other!)).status).toBe(401);
  });
});
