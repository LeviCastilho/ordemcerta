import type {
  HistoryEntry,
  OrderDetail,
  OrderItem,
  OrderSummary,
  PublicOrder,
  Vehicle,
} from "@ordemcerta/api/contracts";

export const vehicle: Vehicle = {
  id: 5,
  plate: "TST1A23",
  make: "Fiat",
  model: "Uno",
  year: 2012,
  color: "Branco",
};

const priced: OrderItem = {
  id: 31,
  kind: "PART",
  description: "Disco de freio",
  quantityHundredths: 200,
  unitPriceCents: 16_490,
  discountCents: 1_980,
  totalCents: 31_000,
};
const created: HistoryEntry = {
  id: 1,
  action: "CREATED",
  actor: "Rui",
  byCustomer: false,
  createdAt: "2026-05-04T12:00:00.000Z",
  details: {},
};

/** A mesma ordem, no formato que a API manda para cada cargo. */
export const attendantOrder: OrderDetail = {
  id: 7,
  status: "DRAFT",
  createdAt: "2026-05-04T12:00:00.000Z",
  vehicle,
  mechanic: { id: 3, name: "Téo" },
  customer: { id: 4, name: "Bia Teste", phone: "5511912345678" },
  mileageKm: 87_500,
  complaint: "Barulho ao frear",
  diagnosis: "",
  items: [priced],
  photos: [],
  decision: null,
  validUntil: "2099-05-11",
  history: [created],
  allowed: { statuses: ["AWAITING_APPROVAL", "CANCELED"], items: true, changes: true },
  totals: { partsCents: 31_000, laborCents: 0, discountCents: 1_980, totalCents: 31_000 },
  link: null,
};
export const ownerOrder: OrderDetail = {
  ...attendantOrder,
  items: [{ ...priced, unitCostCents: 9_800 }],
  margin: { costCents: 19_600, marginCents: 11_400, itemsWithoutCost: 0 },
};
const { id, kind, description, quantityHundredths } = priced;
const { totals: _totals, link: _link, ...withoutValues } = attendantOrder;
export const mechanicOrder: OrderDetail = {
  ...withoutValues,
  status: "IN_PROGRESS",
  customer: { name: "Bia Teste" },
  items: [{ id, kind, description, quantityHundredths }],
  allowed: { statuses: ["READY", "WAITING_PART"], items: false, changes: true },
};

const { status, createdAt, mechanic } = attendantOrder;
export const summary: OrderSummary = {
  id: 7,
  status,
  createdAt,
  vehicle,
  mechanic,
  customerName: "Bia Teste",
  decision: null,
  totalCents: 31_000,
};

const { id: _id, ...car } = vehicle;
export const publicOrder: PublicOrder = {
  number: 7,
  shop: { name: "Oficina Teste", address: "Rua Um, 1", phone: "" },
  isDemo: false,
  status: "AWAITING_APPROVAL",
  vehicle: car,
  items: [
    {
      kind,
      description,
      quantityHundredths,
      unitPriceCents: 16_490,
      discountCents: 1_980,
      totalCents: 31_000,
    },
  ],
  totals: attendantOrder.totals!,
  validUntil: "2099-05-11",
  quoteVersion: 3,
  canDecide: true,
  quoteExpired: false,
  decision: null,
  photos: [],
};
