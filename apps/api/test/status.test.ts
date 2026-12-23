import { beforeEach, describe, expect, it } from "vitest";
import type { OrderStatus, Role } from "../src/contracts";
import { STATUS_NAME } from "../src/format";
import { checkTransition, nextStatuses } from "../src/status";
import {
  actAs,
  cleanDatabase,
  createOrder,
  createTestApp,
  NOW,
  prisma,
  TODAY,
  type Person,
} from "./helpers";

const ALL = Object.keys(STATUS_NAME) as OrderStatus[];

/** Escrito à mão, de propósito: é a regra combinada, não uma cópia do código. */
const ALLOWED: Record<OrderStatus, { office: OrderStatus[]; mechanic: OrderStatus[] }> = {
  DRAFT: { office: ["AWAITING_APPROVAL", "CANCELED"], mechanic: [] },
  AWAITING_APPROVAL: { office: ["DRAFT", "CANCELED"], mechanic: [] },
  APPROVED: {
    office: ["IN_PROGRESS", "WAITING_PART", "AWAITING_APPROVAL", "CANCELED"],
    mechanic: ["IN_PROGRESS", "WAITING_PART"],
  },
  IN_PROGRESS: {
    office: ["READY", "WAITING_PART", "AWAITING_APPROVAL", "CANCELED"],
    mechanic: ["READY", "WAITING_PART"],
  },
  WAITING_PART: {
    office: ["IN_PROGRESS", "AWAITING_APPROVAL", "CANCELED"],
    mechanic: ["IN_PROGRESS"],
  },
  READY: { office: ["DELIVERED", "IN_PROGRESS"], mechanic: ["IN_PROGRESS"] },
  DELIVERED: { office: [], mechanic: [] },
  CANCELED: { office: [], mechanic: [] },
};

describe("para onde cada status pode ir", () => {
  const cases = ALL.flatMap((from) => ALL.map((to) => [from, to] as const));

  it.each(cases)("%s para %s", (from, to) => {
    const { office, mechanic } = ALLOWED[from];
    const expected = (role: Role) => {
      if ((role === "MECHANIC" ? mechanic : office).includes(to)) return "ok";
      return office.includes(to) ? "forbidden" : "invalid";
    };
    for (const role of ["OWNER", "ATTENDANT", "MECHANIC"] as const) {
      expect(checkTransition(from, to, role)).toBe(expected(role));
    }
  });

  it("ninguém da oficina consegue aprovar", () => {
    for (const role of ["OWNER", "ATTENDANT", "MECHANIC"] as const) {
      for (const from of ALL) expect(nextStatuses(from, role)).not.toContain("APPROVED");
    }
  });
});

describe("o servidor recusa o que a tela não oferece", () => {
  const app = createTestApp();
  let attendant: Person;
  let mechanic: Person;
  beforeEach(async () => {
    await cleanDatabase();
    attendant = await actAs(app, "ATTENDANT");
    mechanic = await actAs(app, "MECHANIC");
  });

  const move = (person: Person, id: number, status: string) =>
    person.put(`/orders/${id}/status`, { status });
  const statusOf = async (id: number) =>
    (await prisma.serviceOrder.findUniqueOrThrow({ where: { id } })).status;

  it("transição inválida responde 409 e não muda nada", async () => {
    const { id } = await createOrder({ status: "DRAFT" });
    const response = await move(attendant, id, "DELIVERED");
    expect(response.status).toBe(409);
    expect(response.body.error).toMatchObject({
      code: "INVALID_STATUS",
      message: 'Uma ordem com status "rascunho" não pode ir para "entregue".',
    });
    expect(await statusOf(id)).toBe("DRAFT");
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it("aprovar pela oficina responde 409 e explica o caminho", async () => {
    const { id } = await createOrder({ status: "AWAITING_APPROVAL" });
    const response = await move(attendant, id, "APPROVED");
    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe("Só o cliente aprova o orçamento, pelo link.");
  });

  it("status que não existe responde 422", async () => {
    const { id } = await createOrder();
    expect((await move(attendant, id, "SOLD")).status).toBe(422);
  });

  it("o mecânico começa e termina, mas não entrega", async () => {
    const { id } = await createOrder({ status: "APPROVED", mechanicId: mechanic.id });
    expect((await move(mechanic, id, "IN_PROGRESS")).status).toBe(204);
    expect((await move(mechanic, id, "READY")).status).toBe(204);
    expect((await move(mechanic, id, "DELIVERED")).status).toBe(403);
    expect(await statusOf(id)).toBe("READY");
  });

  it("pedir aprovação exige item e põe a validade", async () => {
    const empty = await createOrder({ items: [] });
    const refused = await move(attendant, empty.id, "AWAITING_APPROVAL");
    expect(refused.body.error.code).toBe("NO_ITEMS");

    const { id } = await createOrder();
    expect((await move(attendant, id, "AWAITING_APPROVAL")).status).toBe(204);
    const { body } = await attendant.get(`/orders/${id}`);
    expect(body.validUntil).toBe("2026-03-17");
  });

  it("mantém a validade escolhida, mas renova a que já venceu", async () => {
    const send = async (validUntil: string) => {
      const { id } = await createOrder({ validUntil: new Date(`${validUntil}T00:00:00Z`) });
      await move(attendant, id, "AWAITING_APPROVAL");
      return (await attendant.get(`/orders/${id}`)).body.validUntil;
    };
    expect(await send("2026-03-25")).toBe("2026-03-25");
    expect(await send(TODAY)).toBe(TODAY);
    expect(await send("2026-03-09")).toBe("2026-03-17");
  });

  it("entregar guarda quando foi, e a ordem encerrada não muda mais", async () => {
    const { id, items } = await createOrder({ status: "READY" });
    expect((await move(attendant, id, "DELIVERED")).status).toBe(204);
    const { deliveredAt } = await prisma.serviceOrder.findUniqueOrThrow({ where: { id } });
    expect(deliveredAt).toEqual(NOW);

    const details = { mileageKm: 1, complaint: "Outra coisa", mechanicId: null };
    const attempts = await Promise.all([
      move(attendant, id, "IN_PROGRESS"),
      attendant.put(`/orders/${id}`, details),
      attendant.put(`/orders/${id}/diagnosis`, { diagnosis: "Outro" }),
      attendant.put(`/orders/${id}/validity`, { validUntil: "2026-04-01" }),
      attendant.delete(`/orders/${id}/items/${items[0]!.id}`),
    ]);
    expect(attempts.map(({ status }) => status)).toEqual([409, 409, 409, 409, 409]);
  });

  it("dois toques ao mesmo tempo contam uma vez só", async () => {
    const { id } = await createOrder({ status: "READY" });
    const responses = await Promise.all([1, 2, 3, 4].map(() => move(attendant, id, "DELIVERED")));
    expect(responses.filter(({ status }) => status === 204)).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { orderId: id } })).toBe(1);
  });
});
