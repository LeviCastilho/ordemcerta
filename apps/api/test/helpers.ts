import supertest from "supertest";
import { inject } from "vitest";
import { createApp, type AppOptions } from "../src/app";
import type { OrderStatus, Role } from "../src/contracts";
import { createPrisma } from "../src/db";
import { hashPassword } from "../src/password";
import type { PhotoStorage } from "../src/storage";

export const prisma = createPrisma(inject("databaseUrl"));

/** Terça-feira, 10 de março de 2026, 8h em São Paulo. */
export const NOW = new Date("2026-03-10T11:00:00Z");
export const TODAY = "2026-03-10";

/** Armazenamento em memória: a API não sabe a diferença, como não saberia com um S3. */
export const files = new Map<string, Buffer>();
export const storage: PhotoStorage = {
  save: async (key, data) => void files.set(key, data),
  read: async (key) => files.get(key)!,
  remove: async (key) => void files.delete(key),
};

export function createTestApp(options: Partial<AppOptions> = {}) {
  return supertest(
    createApp({
      prisma,
      storage,
      jwtSecret: "segredo-usado-so-nos-testes-automaticos",
      webOrigin: "http://localhost:5177",
      secureCookie: false,
      trustProxy: 0,
      now: () => NOW,
      limits: { page: 1000, photos: 1000 },
      ...options,
    }),
  );
}

type App = ReturnType<typeof createTestApp>;

export async function cleanDatabase() {
  files.clear();
  await prisma.serviceOrder.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.user.deleteMany();
  await prisma.shop.deleteMany();
  await prisma.shop.create({
    data: { name: "Oficina de teste", address: "Rua dos Testes, 1", phone: "" },
  });
}

export const PASSWORD = "senha-so-de-teste";
const passwordHash = hashPassword(PASSWORD);

export async function createUser(role: Role, data = {}) {
  const email = `${role.toLowerCase()}-${crypto.randomUUID()}@teste.example`;
  return prisma.user.create({
    data: { name: "Pessoa de teste", email, role, passwordHash: await passwordHash, ...data },
  });
}

/** Entra de verdade e devolve o cookie da sessão. */
export async function signIn(app: App, email: string) {
  const response = await app.post("/api/auth/login").send({ email, password: PASSWORD });
  const [cookie] = response.headers["set-cookie"] as unknown as string[];
  return cookie!.split(";")[0]!;
}

/** Cria a pessoa, entra e devolve um jeito curto de chamar a API como ela. */
export async function actAs(app: App, role: Role, data = {}) {
  const user = await createUser(role, data);
  const cookie = await signIn(app, user.email);
  const call =
    (method: "get" | "post" | "put" | "delete") =>
    (path: string, body: object = {}) => {
      const request = app[method](`/api${path}`).set("cookie", cookie);
      return method === "get" ? request.query(body) : request.send(body);
    };
  return {
    id: user.id,
    email: user.email,
    cookie,
    get: call("get"),
    post: call("post"),
    put: call("put"),
    delete: call("delete"),
  };
}

export type Person = Awaited<ReturnType<typeof actAs>>;

let plates = 0;
export const newPlate = () => `ZZZ${String(plates++).padStart(4, "0")}`;

export const createVehicle = ({ plate = newPlate(), ...customer } = {} as VehicleOptions) =>
  prisma.vehicle.create({
    data: {
      plate,
      make: "Marca",
      model: "Modelo",
      year: 2015,
      color: "Prata",
      customer: { create: { name: "Cliente de teste", phone: "5511900000000", ...customer } },
    },
  });
type VehicleOptions = { plate?: string; name?: string; phone?: string };

/** Preço e custo com números que não aparecem em mais nenhum lugar das respostas. */
export const PRICE = 98_765;
export const COST = 43_217;

export const part = (data = {}) => ({
  kind: "PART" as const,
  description: "Pastilha de freio",
  quantityHundredths: 100,
  unitPriceCents: PRICE,
  discountCents: 0,
  ...data,
});

type OrderOptions = {
  status?: OrderStatus;
  vehicleId?: number;
  mechanicId?: number;
  items?: object[];
  [field: string]: unknown;
};

/** Põe a ordem direto no status que o teste precisa. */
export async function createOrder({ vehicleId, items = [part()], ...data }: OrderOptions = {}) {
  return prisma.serviceOrder.create({
    data: {
      vehicleId: vehicleId ?? (await createVehicle()).id,
      mileageKm: 50_000,
      complaint: "Barulho ao frear",
      items: { create: items as ReturnType<typeof part>[] },
      ...data,
    },
    include: { items: true },
  });
}
