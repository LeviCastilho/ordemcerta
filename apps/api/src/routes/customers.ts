import { Router } from "express";
import { z } from "zod";
import type { CustomerDetail, CustomerSummary, Page, VehicleCard } from "../contracts";
import { Prisma, type PrismaClient } from "../db";
import { invalidField, notFound } from "../errors";
import { summaryInclude, toSummary, toVehicle } from "../present";
import { vehicleSearch } from "../search";
import { CLOSED_STATUSES } from "../status";
import * as v from "../validation";

const PAGE_SIZE = 20;
const MAX_HITS = 8;

const vehicleSchema = z.object({
  plate: v.plate,
  make: v.text("a marca", 2, 40),
  model: v.text("o modelo", 1, 60),
  year: v.integer(1900, new Date().getFullYear() + 1),
  color: v.text("a cor", 2, 30),
});
const customerSchema = z.object({
  name: v.text("o nome", 2, 80),
  phone: v.phone,
  email: v.optionalEmail,
  note: v.optionalText(500),
});
/** Na oficina, o cliente chega com um carro: os dois são cadastrados juntos. */
const newCustomerSchema = customerSchema.extend({ vehicle: vehicleSchema });

const cardInclude = {
  customer: { select: { id: true, name: true, phone: true } },
  orders: {
    where: { status: { notIn: CLOSED_STATUSES } },
    select: { id: true, status: true },
    orderBy: { id: "desc" },
    take: 1,
  },
} satisfies Prisma.VehicleInclude;

const toCard = (
  vehicle: Prisma.VehicleGetPayload<{ include: typeof cardInclude }>,
): VehicleCard => ({
  vehicle: toVehicle(vehicle),
  customer: vehicle.customer,
  openOrder: vehicle.orders[0] ?? null,
});

export function customerRoutes(prisma: PrismaClient): Router {
  const router = Router();

  async function assertPlateFree(plate: string, field: string, exceptId?: number) {
    const taken = await prisma.vehicle.findFirst({
      where: { plate, id: { not: exceptId } },
      select: { customer: { select: { name: true } } },
    });
    if (taken) throw plateTaken(field, taken.customer.name);
  }

  const plateTaken = (field: string, owner?: string) =>
    invalidField(field, `Esta placa já está cadastrada${owner ? `, em nome de ${owner}` : ""}.`);

  /** A conferência acima já avisa. O índice único cobre dois cadastros ao mesmo tempo. */
  const savePlate = <T>(field: string, save: Promise<T>): Promise<T> =>
    save.catch((error: unknown) => {
      const duplicated =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      throw duplicated ? plateTaken(field) : error;
    });

  router.get("/search", async (req, res) => {
    const { q } = v.parse(z.object({ q: v.search }), req.query);
    if (q.length < 2) return void res.json([] satisfies VehicleCard[]);
    const vehicles = await prisma.vehicle.findMany({
      where: vehicleSearch(q),
      include: cardInclude,
      orderBy: [{ customer: { name: "asc" } }, { id: "asc" }],
      take: MAX_HITS,
    });
    res.json(vehicles.map(toCard));
  });

  router.get("/vehicles/:id", async (req, res) => {
    const vehicle = await prisma.vehicle.findUnique({
      where: { id: v.readId(req, "Veículo não encontrado.") },
      include: cardInclude,
    });
    if (!vehicle) throw notFound("Veículo não encontrado.");
    res.json(toCard(vehicle));
  });

  router.get("/customers", async (req, res) => {
    const { q, page } = v.parse(z.object({ q: v.search, page: v.page }), req.query);
    const where: Prisma.CustomerWhereInput = q ? { vehicles: { some: vehicleSearch(q) } } : {};
    const [total, customers] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.findMany({
        where,
        include: { vehicles: { orderBy: { id: "asc" } } },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ]);
    res.json({
      items: customers.map(({ id, name, phone, vehicles }) => ({
        id,
        name,
        phone,
        vehicles: vehicles.map(toVehicle),
      })),
      total,
      page,
      pageSize: PAGE_SIZE,
    } satisfies Page<CustomerSummary>);
  });

  router.get("/customers/:id", async (req, res) => {
    const customer = await prisma.customer.findUnique({
      where: { id: v.readId(req, "Cliente não encontrado.") },
      include: {
        vehicles: {
          include: { orders: { include: summaryInclude, orderBy: { id: "desc" } } },
          orderBy: { id: "asc" },
        },
      },
    });
    if (!customer) throw notFound("Cliente não encontrado.");
    res.json({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      note: customer.note,
      vehicles: customer.vehicles.map((vehicle) => ({
        ...toVehicle(vehicle),
        orders: vehicle.orders.map((order) => toSummary(order, res.locals.user.role)),
      })),
    } satisfies CustomerDetail);
  });

  router.post("/customers", async (req, res) => {
    const { vehicle, ...customer } = v.parse(newCustomerSchema, req.body);
    await assertPlateFree(vehicle.plate, "vehicle.plate");
    const created = await savePlate(
      "vehicle.plate",
      prisma.customer.create({
        data: { ...customer, vehicles: { create: vehicle } },
        select: { id: true, vehicles: { select: { id: true } } },
      }),
    );
    res.status(201).json({ id: created.id, vehicleId: created.vehicles[0]!.id });
  });

  router.put("/customers/:id", async (req, res) => {
    const id = v.readId(req, "Cliente não encontrado.");
    const data = v.parse(customerSchema, req.body);
    const { count } = await prisma.customer.updateMany({ where: { id }, data });
    if (count === 0) throw notFound("Cliente não encontrado.");
    res.status(204).end();
  });

  router.post("/customers/:id/vehicles", async (req, res) => {
    const customerId = v.readId(req, "Cliente não encontrado.");
    const data = v.parse(vehicleSchema, req.body);
    if (!(await prisma.customer.findUnique({ where: { id: customerId } }))) {
      throw notFound("Cliente não encontrado.");
    }
    await assertPlateFree(data.plate, "plate");
    const { id } = await savePlate(
      "plate",
      prisma.vehicle.create({ data: { ...data, customerId }, select: { id: true } }),
    );
    res.status(201).json({ id });
  });

  router.put("/vehicles/:id", async (req, res) => {
    const id = v.readId(req, "Veículo não encontrado.");
    const data = v.parse(vehicleSchema, req.body);
    await assertPlateFree(data.plate, "plate", id);
    const { count } = await savePlate("plate", prisma.vehicle.updateMany({ where: { id }, data }));
    if (count === 0) throw notFound("Veículo não encontrado.");
    res.status(204).end();
  });

  return router;
}
