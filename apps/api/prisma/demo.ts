import { DateTime } from "luxon";
import type { SessionUser } from "../src/contracts";
import type { PrismaClient } from "../src/db";
import * as orders from "../src/orders";
import { hashPassword } from "../src/password";
import { removePhotos, storePhoto } from "../src/photos";
import type { PhotoStorage } from "../src/storage";
import { TIME_ZONE } from "../src/time";
import * as demo from "./demo-data";
import { history, regulars } from "./demo-history";
import { drawPhoto } from "./demo-photos";

/**
 * Monta a oficina de demonstração em volta da data atual. Pode rodar quantas vezes
 * quiser: só cria o que falta e nunca muda o que já existe.
 *
 * Devolve o token do link de um orçamento que está esperando resposta, para quem
 * instalou abrir a página do cliente. Null quando não há ordem nova.
 */
export const seedDemo = (
  prisma: PrismaClient,
  storage: PhotoStorage,
  now = new Date(),
): Promise<string | null> =>
  // Uma transação só: ou a oficina nasce inteira, ou nada é gravado. E são milhares de
  // comandos, que levariam o dobro do tempo se cada um fosse confirmado no disco.
  // As transações de orders.ts rodam dentro desta, e o Prisma cuida disso.
  prisma.$transaction((tx) => buildShop(tx as PrismaClient, storage, now), {
    isolationLevel: "ReadCommitted",
    timeout: 110_000,
  });

async function buildShop(prisma: PrismaClient, storage: PhotoStorage, now: Date) {
  await prisma.shop.upsert({ where: { id: 1 }, update: {}, create: demo.shop });
  await createAccounts(prisma, now);
  if ((await prisma.customer.count()) > 0) return null;
  await createCustomers(prisma);

  let token: string | null = null;
  // Pela data de abertura, para o número da ordem crescer junto com ela.
  const drafts = [...history, ...demo.orders].sort((a, b) => hoursOpen(b) - hoursOpen(a));
  const team = await prisma.user.findMany({ select: userSelect, where: { isDemo: true } });
  for (const draft of drafts) {
    token = (await createOrder(prisma, storage, draft, now, team)) ?? token;
  }
  return token;
}

async function createAccounts(prisma: PrismaClient, now: Date) {
  for (const { password, ...account } of demo.accounts) {
    if (await prisma.user.findUnique({ where: { email: account.email } })) continue;
    // Sem senha combinada, ninguém entra: a conta nasce com uma que não fica anotada.
    const passwordHash = await hashPassword(password ?? crypto.randomUUID());
    await prisma.user.create({ data: { ...account, isDemo: true, passwordHash, createdAt: now } });
  }
}

async function createCustomers(prisma: PrismaClient) {
  for (const [index, { name, note, vehicles }] of [...demo.customers, ...regulars].entries()) {
    const phone = `55009${String(10_000_000 + index * 137_731).slice(0, 8)}`;
    await prisma.customer.create({ data: { name, note, phone, vehicles: { create: vehicles } } });
  }
}

const userSelect = { id: true, name: true, email: true, role: true, isDemo: true };

/**
 * Leva a ordem até o status dela pelas mesmas funções que a tela usa. Cada passo
 * tem as regras conferidas, então a demonstração nunca mostra algo impossível.
 */
async function createOrder(
  prisma: PrismaClient,
  storage: PhotoStorage,
  draft: demo.DemoOrder,
  now: Date,
  team: SessionUser[],
): Promise<string | null> {
  const attendant = team.find(({ name }) => name === "Davi Moura")!;
  const mechanic = draft.mechanic && team.find(({ name }) => name === draft.mechanic)!;
  const vehicle = await prisma.vehicle.findUniqueOrThrow({
    where: { plate: draft.plate },
    include: { customer: true },
  });

  const times = timeline(draft, now);
  const id = await orders.createOrder(prisma, attendant, {
    vehicleId: vehicle.id,
    mileageKm: draft.mileageKm,
    complaint: draft.complaint,
    diagnosis: draft.diagnosis,
    mechanicId: mechanic?.id ?? null,
  });
  for (const photo of draft.photos ?? []) {
    const stored = await storePhoto(storage, await drawPhoto(photo.drawing));
    await orders.addPhotos(prisma, mechanic!, id, [stored], photo.category);
    await prisma.serviceOrderPhoto.update({
      where: { storageKey: stored.storageKey },
      data: { visibleToCustomer: photo.visible },
    });
  }
  for (const item of draft.items) await orders.addItem(prisma, attendant, id, item);

  let token: string | null = null;
  const move = (user: SessionUser, status: demo.DemoOrder["status"], at: Date) =>
    orders.changeStatus(prisma, user, id, status, at);
  if (times.sent) {
    await move(attendant, "AWAITING_APPROVAL", times.sent);
    ({ token } = await orders.createLink(prisma, attendant, id, 30, times.sent));
  }
  if (times.answered) {
    const { quoteVersion } = await prisma.serviceOrder.findUniqueOrThrow({ where: { id } });
    const decision = draft.refused ? "REFUSED" : "APPROVED";
    const answer = { decision, name: vehicle.customer.name, quoteVersion } as const;
    await orders.decideByLink(prisma, token!, answer, times.answered);
  }
  if (times.canceled) await move(attendant, "CANCELED", times.canceled);
  if (times.started) await move(mechanic!, "IN_PROGRESS", times.started);
  if (times.waiting) await move(mechanic!, "WAITING_PART", times.waiting);
  if (times.ready) await move(mechanic!, "READY", times.ready);
  if (times.delivered) await move(attendant, "DELIVERED", times.delivered);

  await setDates(prisma, id, times);
  return draft.status === "AWAITING_APPROVAL" ? token : null;
}

type Step =
  "opened" | "sent" | "answered" | "canceled" | "started" | "waiting" | "ready" | "delivered";

/** Os passos até cada status e quantas horas de oficina aberta vieram antes de cada um. */
const STEPS: Record<Step, number> = {
  opened: 0,
  sent: 1.5,
  answered: 2.2,
  canceled: 6,
  started: 1.8,
  waiting: 1.2,
  ready: 4.5,
  delivered: 3.1,
};

const PATHS: Record<demo.DemoOrder["status"], Step[]> = {
  DRAFT: ["opened"],
  AWAITING_APPROVAL: ["opened", "sent"],
  APPROVED: ["opened", "sent", "answered"],
  IN_PROGRESS: ["opened", "sent", "answered", "started"],
  WAITING_PART: ["opened", "sent", "answered", "started", "waiting"],
  READY: ["opened", "sent", "answered", "started", "ready"],
  DELIVERED: ["opened", "sent", "answered", "started", "ready", "delivered"],
  CANCELED: ["opened", "sent", "answered", "canceled"],
};

const pathOf = ({ status, refused }: demo.DemoOrder) =>
  status === "DRAFT" && refused ? PATHS.APPROVED : PATHS[status];

/** Horas de oficina aberta desde a abertura da ordem. */
const hoursOpen = (draft: demo.DemoOrder) =>
  pathOf(draft).reduce((total, step) => total + STEPS[step], draft.hoursAgo);

/** Do último passo para o primeiro, sempre em horário de oficina aberta. */
function timeline(draft: demo.DemoOrder, now: Date) {
  const path = pathOf(draft);
  const times: Partial<Record<Step, Date>> = {};
  let at = openHoursBefore(now, draft.hoursAgo);
  for (const step of path.toReversed()) {
    times[step] = at;
    at = openHoursBefore(at, STEPS[step]);
  }
  return times as { opened: Date } & Partial<Record<Step, Date>>;
}

/** Volta no tempo contando só a oficina aberta: segunda a sábado, das 8h às 18h. */
export function openHoursBefore(instant: Date, hours: number): Date {
  let at = DateTime.fromJSDate(instant, { zone: TIME_ZONE });
  let minutes = hours * 60;
  for (;;) {
    const opening = at.startOf("day").set({ hour: 8 });
    const closing = opening.set({ hour: 18 });
    if (at > closing) at = closing;
    if (at.weekday !== 7 && at > opening) {
      const today = at.diff(opening, "minutes").minutes;
      if (today >= minutes) return at.minus({ minutes }).toJSDate();
      minutes -= today;
    }
    at = closing.minus({ days: 1 });
  }
}

/** As funções acima registram tudo com a hora de agora. Aqui cada linha ganha a hora da história. */
async function setDates(prisma: PrismaClient, orderId: number, times: ReturnType<typeof timeline>) {
  // updateMany grava sem ler a linha de volta: são milhares delas.
  await prisma.serviceOrder.updateMany({
    where: { id: orderId },
    data: { createdAt: times.opened },
  });
  const logs = await prisma.auditLog.findMany({ where: { orderId }, orderBy: { id: "asc" } });

  // Os itens entram um a um entre a abertura e o envio.
  const firstItem = times.sent
    ? openHoursBefore(times.sent, 0.6)
    : new Date(+times.opened + 5 * 60_000);
  let items = 0;
  const later = [times.canceled, times.started, times.waiting, times.ready, times.delivered];
  const moves = [times.sent, ...later].filter((time) => time !== undefined);
  for (const { id, action } of logs) {
    const createdAt = {
      CREATED: () => times.opened,
      ITEM_ADDED: () => new Date(+firstItem + items++ * 2 * 60_000),
      STATUS_CHANGED: () => moves.shift()!,
      LINK_CREATED: () => new Date(+times.sent! + 60_000),
      APPROVED: () => times.answered!,
      REFUSED: () => times.answered!,
    }[action as "CREATED"]();
    await prisma.auditLog.updateMany({ where: { id }, data: { createdAt } });
  }
}

/** Por que o reset não pode rodar aqui. Null quando pode. */
export function resetRefusal(nodeEnv: string | undefined, databaseUrl: string): string | null {
  if (nodeEnv === "production") return "O reset apaga tudo e não roda em produção.";
  const { hostname } = new URL(databaseUrl);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
    return `O reset só roda com o banco na própria máquina, e este está em ${hostname}.`;
  }
  return null;
}

export async function resetDemo(prisma: PrismaClient, storage: PhotoStorage, now = new Date()) {
  // Só as fotos que o banco conhece: a pasta pode ter outra coisa.
  await removePhotos(storage, await prisma.serviceOrderPhoto.findMany());
  // Em uma transação: se cair no meio, os registros continuam lá e a próxima tentativa recomeça.
  await prisma.$transaction([
    prisma.serviceOrder.deleteMany(),
    prisma.vehicle.deleteMany(),
    prisma.customer.deleteMany(),
    prisma.user.deleteMany(),
    prisma.shop.deleteMany(),
  ]);
  // O número da ordem volta ao início do talão. Senão, recriada todo dia, chegaria a 70.000 em um ano.
  await prisma.$executeRaw`ALTER TABLE service_orders AUTO_INCREMENT = 1001`;
  return seedDemo(prisma, storage, now);
}
