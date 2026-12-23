import type { ItemKind, OrderStatus, PhotoCategory, SessionUser } from "./contracts";
import { Prisma, type PrismaClient } from "./db";
import { ApiError, conflict, forbidden, invalidField, notFound } from "./errors";
import { STATUS_NAME } from "./format";
import { historyItem, record } from "./history";
import { grossOf, totalsOf } from "./money";
import { MAX_PHOTOS_PER_ORDER, type StoredPhoto } from "./photos";
import { visibleTo } from "./session";
import { checkTransition, isClosed, itemsUnlocked } from "./status";
import { addDays, daysFrom, fromDateColumn, localDate, toDateColumn } from "./time";
import { hashToken, newToken } from "./tokens";

type Tx = Prisma.TransactionClient;

/** Quantos dias o orçamento vale quando ninguém escolhe outra data. */
const QUOTE_DAYS = 7;
const MAX_ITEMS = 60;

/**
 * READ COMMITTED faz cada consulta enxergar o que as outras transações já
 * gravaram. No padrão do MySQL (REPEATABLE READ), quem esperou pela trava
 * continuaria vendo a ordem como ela era antes de esperar.
 */
const inTransaction = <T>(prisma: PrismaClient, work: (tx: Tx) => Promise<T>) =>
  prisma.$transaction(work, { isolationLevel: "ReadCommitted", maxWait: 8_000, timeout: 10_000 });

/**
 * Trava a ordem até o fim da transação e devolve como ela está agora. Toda mudança
 * passa por aqui, da oficina e do cliente: ninguém aprova um orçamento no meio de
 * uma edição, e dois toques no botão nunca viram duas aprovações.
 */
async function lockOrder(tx: Tx, where: Prisma.ServiceOrderWhereInput) {
  const found = await tx.serviceOrder.findFirst({ where, select: { id: true } });
  if (found) {
    await tx.$queryRaw`SELECT id FROM service_orders WHERE id = ${found.id} FOR UPDATE`;
    const order = await tx.serviceOrder.findFirst({
      where: { AND: [{ id: found.id }, where] },
      include: { items: true, mechanic: { select: { name: true } } },
    });
    if (order) return order;
  }
  throw notFound("Ordem não encontrada.");
}

type LockedOrder = Awaited<ReturnType<typeof lockOrder>>;

const changeOrder = <T>(
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  work: (tx: Tx, order: LockedOrder) => Promise<T>,
) =>
  inTransaction(prisma, async (tx) =>
    work(tx, await lockOrder(tx, { id: orderId, ...visibleTo(user) })),
  );

function assertOpen({ status }: { status: OrderStatus }): void {
  if (isClosed(status)) {
    throw conflict("ORDER_CLOSED", `Esta ordem está ${STATUS_NAME[status]} e não muda mais.`);
  }
}

function assertItemsUnlocked({ status }: { status: OrderStatus }): void {
  assertOpen({ status });
  if (!itemsUnlocked(status)) {
    throw conflict(
      "ITEMS_LOCKED",
      "O cliente já aprovou estes itens. Volte a ordem para aguardando aprovação antes de mudar.",
    );
  }
}

// ---------- Dados da ordem ----------

export type OrderInput = { mileageKm: number; complaint: string; mechanicId: number | null };

async function findMechanic(tx: Tx, id: number | null) {
  if (id === null) return null;
  const mechanic = await tx.user.findFirst({ where: { id, role: "MECHANIC", active: true } });
  if (!mechanic) throw invalidField("mechanicId", "Escolha um mecânico da lista.");
  return mechanic;
}

export function createOrder(
  prisma: PrismaClient,
  user: SessionUser,
  input: OrderInput & { vehicleId: number; diagnosis: string },
): Promise<number> {
  return inTransaction(prisma, async (tx) => {
    const vehicle = await tx.vehicle.findUnique({ where: { id: input.vehicleId } });
    if (!vehicle) throw invalidField("vehicleId", "Escolha um veículo da lista.");
    await findMechanic(tx, input.mechanicId);
    const { id } = await tx.serviceOrder.create({ data: input });
    await record(tx, user, id, "CREATED");
    return id;
  });
}

export const updateOrder = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  input: OrderInput,
) =>
  changeOrder(prisma, user, orderId, async (tx, order) => {
    assertOpen(order);
    if (input.mechanicId !== order.mechanicId) {
      const mechanic = await findMechanic(tx, input.mechanicId);
      await record(tx, user, order.id, "MECHANIC_CHANGED", {
        fromMechanic: order.mechanic?.name ?? null,
        toMechanic: mechanic?.name ?? null,
      });
    }
    await tx.serviceOrder.update({ where: { id: order.id }, data: input });
  });

export const updateDiagnosis = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  diagnosis: string,
) =>
  changeOrder(prisma, user, orderId, async (tx, order) => {
    assertOpen(order);
    await tx.serviceOrder.update({ where: { id: order.id }, data: { diagnosis } });
  });

// ---------- Itens ----------

export type ItemInput = {
  kind: ItemKind;
  description: string;
  quantityHundredths: number;
  unitPriceCents: number;
  discountCents: number;
  /** Só chega preenchido quando quem salva é o dono. Sem ele, o custo gravado fica como está. */
  unitCostCents?: number | null;
};

function assertDiscount(input: ItemInput): void {
  if (input.discountCents > grossOf(input)) {
    throw invalidField("discountCents", "O desconto não pode passar do valor do item.");
  }
}

const newQuoteVersion = (tx: Tx, orderId: number) =>
  tx.serviceOrder.update({
    where: { id: orderId },
    data: { quoteVersion: { increment: 1 } },
  });

export const addItem = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  input: ItemInput,
) =>
  changeOrder(prisma, user, orderId, async (tx, order) => {
    assertItemsUnlocked(order);
    assertDiscount(input);
    if (order.items.length >= MAX_ITEMS) {
      throw conflict("TOO_MANY_ITEMS", `Cada ordem aceita até ${MAX_ITEMS} itens.`);
    }
    const item = await tx.serviceOrderItem.create({ data: { ...input, orderId: order.id } });
    await newQuoteVersion(tx, order.id);
    await record(tx, user, order.id, "ITEM_ADDED", { item: historyItem(item) });
  });

const findItem = (order: LockedOrder, itemId: number) => {
  const item = order.items.find(({ id }) => id === itemId);
  if (!item) throw notFound("Item não encontrado.");
  return item;
};

export const updateItem = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  itemId: number,
  input: ItemInput,
) =>
  changeOrder(prisma, user, orderId, async (tx, order) => {
    const current = findItem(order, itemId);
    const before = historyItem(current);
    const after = historyItem(input);
    const customerSees = JSON.stringify(before) !== JSON.stringify(after);
    const costChanged =
      input.unitCostCents !== undefined && input.unitCostCents !== current.unitCostCents;

    // O custo não aparece para o cliente, então o dono completa mesmo depois da aprovação.
    if (customerSees) assertItemsUnlocked(order);
    else assertOpen(order);
    assertDiscount(input);

    await tx.serviceOrderItem.update({ where: { id: itemId }, data: input });
    if (customerSees) {
      await newQuoteVersion(tx, order.id);
      await record(tx, user, order.id, "ITEM_CHANGED", { before, item: after });
    }
    if (costChanged) await record(tx, user, order.id, "COST_CHANGED", { item: after });
  });

export const removeItem = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  itemId: number,
) =>
  changeOrder(prisma, user, orderId, async (tx, order) => {
    assertItemsUnlocked(order);
    const item = findItem(order, itemId);
    if (order.status === "AWAITING_APPROVAL" && order.items.length === 1) {
      throw conflict(
        "LAST_ITEM",
        "O cliente está com este orçamento e ele precisa de pelo menos um item. Volte a ordem para rascunho antes.",
      );
    }
    await tx.serviceOrderItem.delete({ where: { id: itemId } });
    await newQuoteVersion(tx, order.id);
    await record(tx, user, order.id, "ITEM_REMOVED", { item: historyItem(item) });
  });

// ---------- Status e validade ----------

async function moveTo(tx: Tx, user: SessionUser, order: LockedOrder, to: OrderStatus, now: Date) {
  const from = order.status;
  const check = checkTransition(from, to, user.role);
  if (check === "forbidden") throw forbidden("Só o balcão pode fazer essa mudança.");
  if (check === "invalid") {
    throw conflict(
      "INVALID_STATUS",
      from === "AWAITING_APPROVAL" && to === "APPROVED"
        ? "Só o cliente aprova o orçamento, pelo link."
        : `Uma ordem com status "${STATUS_NAME[from]}" não pode ir para "${STATUS_NAME[to]}".`,
    );
  }

  const data: Prisma.ServiceOrderUpdateInput = { status: to };
  if (to === "AWAITING_APPROVAL") {
    if (order.items.length === 0) {
      throw conflict("NO_ITEMS", "Adicione pelo menos um item antes de pedir a aprovação.");
    }
    const today = localDate(now);
    if (!order.validUntil || fromDateColumn(order.validUntil) < today) {
      data.validUntil = toDateColumn(addDays(today, QUOTE_DAYS));
    }
    // Uma resposta antiga não vale para o orçamento novo.
    Object.assign(data, { decision: null, decidedBy: null, decidedAt: null });
  }
  if (to === "DELIVERED") data.deliveredAt = now;

  await tx.serviceOrder.update({ where: { id: order.id }, data });
  await record(tx, user, order.id, "STATUS_CHANGED", { fromStatus: from, toStatus: to });
}

export const changeStatus = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  to: OrderStatus,
  now: Date,
) => changeOrder(prisma, user, orderId, (tx, order) => moveTo(tx, user, order, to, now));

async function saveValidity(tx: Tx, order: LockedOrder, validUntil: string, now: Date) {
  assertItemsUnlocked(order);
  if (validUntil < localDate(now)) {
    throw invalidField("validUntil", "Escolha hoje ou um dia mais para a frente.");
  }
  await tx.serviceOrder.update({
    where: { id: order.id },
    data: { validUntil: toDateColumn(validUntil) },
  });
}

export const setValidity = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  validUntil: string,
  now: Date,
) => changeOrder(prisma, user, orderId, (tx, order) => saveValidity(tx, order, validUntil, now));

// ---------- Fotos ----------

export function assertRoomForPhotos(current: number, adding: number): void {
  if (current + adding > MAX_PHOTOS_PER_ORDER) {
    throw conflict(
      "TOO_MANY_PHOTOS",
      `Cada ordem aceita até ${MAX_PHOTOS_PER_ORDER} fotos, e esta já tem ${current}.`,
    );
  }
}

/** Confere antes de gastar processamento com o arquivo. */
export async function assertCanAddPhotos(
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  adding: number,
) {
  const order = await prisma.serviceOrder.findFirst({
    where: { id: orderId, ...visibleTo(user) },
    select: { status: true, _count: { select: { photos: true } } },
  });
  if (!order) throw notFound("Ordem não encontrada.");
  assertOpen(order);
  assertRoomForPhotos(order._count.photos, adding);
}

export const addPhotos = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  photos: StoredPhoto[],
  category: PhotoCategory,
) =>
  changeOrder(prisma, user, orderId, async (tx, order) => {
    assertOpen(order);
    const current = await tx.serviceOrderPhoto.count({ where: { orderId: order.id } });
    assertRoomForPhotos(current, photos.length);
    await tx.serviceOrderPhoto.createMany({
      data: photos.map((photo) => ({
        ...photo,
        category,
        orderId: order.id,
        uploadedById: user.id,
      })),
    });
  });

async function findPhoto(tx: Tx, orderId: number, photoId: number) {
  const photo = await tx.serviceOrderPhoto.findFirst({ where: { id: photoId, orderId } });
  if (!photo) throw notFound("Foto não encontrada.");
  return photo;
}

export const updatePhoto = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  photoId: number,
  data: { category: PhotoCategory; visibleToCustomer: boolean },
) =>
  changeOrder(prisma, user, orderId, async (tx, order) => {
    assertOpen(order);
    await findPhoto(tx, order.id, photoId);
    await tx.serviceOrderPhoto.update({ where: { id: photoId }, data });
  });

/** Tira do banco e devolve a foto, para quem chamou apagar os arquivos. */
export const deletePhoto = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  photoId: number,
) =>
  changeOrder(prisma, user, orderId, async (tx, order) => {
    assertOpen(order);
    const photo = await findPhoto(tx, order.id, photoId);
    if (user.role === "MECHANIC" && photo.uploadedById !== user.id) {
      throw forbidden("Você só pode apagar as fotos que enviou.");
    }
    return tx.serviceOrderPhoto.delete({ where: { id: photoId } });
  });

// ---------- Link do cliente ----------

/** Gera um link novo e corta o anterior na mesma transação: só um funciona por vez. */
async function issueLink(tx: Tx, user: SessionUser, order: LockedOrder, days: number, now: Date) {
  if (order.status === "CANCELED") assertOpen(order);
  await tx.publicLink.updateMany({
    where: { orderId: order.id, revokedAt: null },
    data: { revokedAt: now },
  });
  const token = newToken();
  const expiresAt = daysFrom(now, days);
  await tx.publicLink.create({
    data: { orderId: order.id, tokenHash: hashToken(token), expiresAt, createdById: user.id },
  });
  await record(tx, user, order.id, "LINK_CREATED");
  return { token, expiresAt };
}

export const createLink = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  days: number,
  now: Date,
) => changeOrder(prisma, user, orderId, (tx, order) => issueLink(tx, user, order, days, now));

/** Leva o orçamento para o cliente: status, validade e link saem juntos, ou nada muda. */
export const requestApproval = (
  prisma: PrismaClient,
  user: SessionUser,
  orderId: number,
  { validUntil, days }: { validUntil: string; days: number },
  now: Date,
) =>
  changeOrder(prisma, user, orderId, async (tx, order) => {
    await moveTo(tx, user, order, "AWAITING_APPROVAL", now);
    await saveValidity(tx, order, validUntil, now);
    return issueLink(tx, user, order, days, now);
  });

export const revokeLink = (prisma: PrismaClient, user: SessionUser, orderId: number, now: Date) =>
  changeOrder(prisma, user, orderId, async (tx, order) => {
    const { count } = await tx.publicLink.updateMany({
      where: { orderId: order.id, revokedAt: null },
      data: { revokedAt: now },
    });
    if (count === 0) throw notFound("Esta ordem não tem link ativo.");
    await record(tx, user, order.id, "LINK_REVOKED");
  });

/** Confere o link e devolve a ordem dele. Só quem tem o token inteiro chega aqui. */
export async function openLink(db: Tx, token: string, now: Date): Promise<number> {
  const link = await db.publicLink.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!link) {
    throw notFound("Este link não existe. Confira se ele veio inteiro na mensagem.");
  }
  if (link.revokedAt) {
    throw new ApiError(
      410,
      "LINK_REVOKED",
      "Este link foi desativado. Procure uma mensagem mais recente ou peça outro à oficina.",
    );
  }
  if (link.expiresAt <= now) {
    throw new ApiError(410, "LINK_EXPIRED", "Este link venceu. Peça outro à oficina.");
  }
  return link.orderId;
}

export type DecisionInput = {
  decision: "APPROVED" | "REFUSED";
  name: string;
  /** Versão do orçamento que o cliente estava lendo. */
  quoteVersion: number;
};

/** O cliente aprova ou recusa. A recusa devolve a ordem para rascunho, para a oficina rever. */
export function decideByLink(
  prisma: PrismaClient,
  token: string,
  { decision, name, quoteVersion }: DecisionInput,
  now: Date,
) {
  return inTransaction(prisma, async (tx) => {
    const order = await lockOrder(tx, { id: await openLink(tx, token, now) });
    // De novo com a trava na mão: o link pode ter sido trocado enquanto esperava.
    await openLink(tx, token, now);

    if (order.status !== "AWAITING_APPROVAL") {
      const answer = { APPROVED: "aprovado", REFUSED: "recusado" };
      throw conflict(
        "NOT_AWAITING",
        order.decision
          ? `Este orçamento já foi ${answer[order.decision]} por ${order.decidedBy}.`
          : "Este orçamento não está esperando resposta.",
      );
    }
    if (order.quoteVersion !== quoteVersion) {
      throw conflict(
        "QUOTE_CHANGED",
        "A oficina mudou o orçamento enquanto você lia. Confira de novo antes de responder.",
      );
    }
    if (decision === "APPROVED" && isQuoteExpired(order, now)) {
      throw conflict(
        "QUOTE_EXPIRED",
        "A validade deste orçamento terminou. Peça um novo à oficina.",
      );
    }

    await tx.serviceOrder.update({
      where: { id: order.id },
      data: {
        status: decision === "APPROVED" ? "APPROVED" : "DRAFT",
        decision,
        decidedBy: name,
        decidedAt: now,
      },
    });
    await record(tx, { id: null, name }, order.id, decision, {
      totalCents: totalsOf(order.items).totalCents,
    });
  });
}

export const isQuoteExpired = (order: { validUntil: Date | null }, now: Date): boolean =>
  order.validUntil !== null && fromDateColumn(order.validUntil) < localDate(now);
