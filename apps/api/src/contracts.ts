/** Formato das respostas da API. O site importa só estes tipos. */

export type Role = "OWNER" | "ATTENDANT" | "MECHANIC";
export type OrderStatus =
  | "DRAFT"
  | "AWAITING_APPROVAL"
  | "APPROVED"
  | "IN_PROGRESS"
  | "WAITING_PART"
  | "READY"
  | "DELIVERED"
  | "CANCELED";
export type ItemKind = "PART" | "LABOR";
export type PhotoCategory = "BEFORE" | "DURING" | "AFTER";

export type ApiErrorBody = {
  error: { code: string; message: string; fields?: Record<string, string> };
};

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  role: Role;
  isDemo: boolean;
};

export type User = SessionUser & { active: boolean };

/** Conta de senha pública, que só existe na demonstração. */
export type DemoAccount = { role: Role; email: string; password: string };

export type Shop = {
  name: string;
  address: string;
  /** Só dígitos. Vazio quando não foi configurado. */
  phone: string;
};

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

// ---------- Clientes e veículos ----------

export type Vehicle = {
  id: number;
  /** Sem hífen, como está no banco. */
  plate: string;
  make: string;
  model: string;
  year: number;
  color: string;
};

export type Customer = { id: number; name: string; phone: string; email: string; note: string };

export type CustomerSummary = Pick<Customer, "id" | "name" | "phone"> & { vehicles: Vehicle[] };

export type CustomerDetail = Customer & {
  vehicles: (Vehicle & { orders: OrderSummary[] })[];
};

/** Veículo com o dono e a ordem que ainda está aberta: a busca rápida devolve uma lista destes. */
export type VehicleCard = {
  vehicle: Vehicle;
  customer: Pick<Customer, "id" | "name" | "phone">;
  openOrder: { id: number; status: OrderStatus } | null;
};

// ---------- Ordens ----------

export type Mechanic = { id: number; name: string };

export type OrderSummary = {
  id: number;
  status: OrderStatus;
  createdAt: string;
  vehicle: Vehicle;
  customerName: string;
  mechanic: Mechanic | null;
  /** Última resposta do cliente ao orçamento. */
  decision: "APPROVED" | "REFUSED" | null;
  /** Não existe na resposta do mecânico. */
  totalCents?: number;
};

export type OrderItem = {
  id: number;
  kind: ItemKind;
  description: string;
  /** 150 = 1,5. */
  quantityHundredths: number;
  /** Os três valores não existem na resposta do mecânico. */
  unitPriceCents?: number;
  discountCents?: number;
  totalCents?: number;
  /** Só existe na resposta do dono. */
  unitCostCents?: number | null;
};

export type Totals = {
  partsCents: number;
  laborCents: number;
  discountCents: number;
  totalCents: number;
};

export type Margin = {
  costCents: number;
  marginCents: number;
  /** Itens sem custo informado: com algum, a margem ainda está incompleta. */
  itemsWithoutCost: number;
};

export type OrderPhoto = {
  id: number;
  category: PhotoCategory;
  width: number;
  height: number;
  visibleToCustomer: boolean;
  /** Quem enviou pode apagar; o balcão também. */
  canDelete: boolean;
};

export type CustomerDecision = { kind: "APPROVED" | "REFUSED"; name: string; at: string };

export type HistoryAction =
  | "CREATED"
  | "STATUS_CHANGED"
  | "MECHANIC_CHANGED"
  | "ITEM_ADDED"
  | "ITEM_CHANGED"
  | "ITEM_REMOVED"
  | "COST_CHANGED"
  | "LINK_CREATED"
  | "LINK_REVOKED"
  | "APPROVED"
  | "REFUSED";

export type HistoryItem = {
  kind: ItemKind;
  description: string;
  quantityHundredths: number;
  /** Não existem na resposta do mecânico. */
  unitPriceCents?: number;
  discountCents?: number;
};

export type HistoryDetails = {
  fromStatus?: OrderStatus;
  toStatus?: OrderStatus;
  fromMechanic?: string | null;
  toMechanic?: string | null;
  item?: HistoryItem;
  /** Como o item era antes da mudança. */
  before?: HistoryItem;
  /** Total que o cliente aprovou ou recusou. Não existe na resposta do mecânico. */
  totalCents?: number;
};

export type HistoryEntry = {
  id: number;
  action: HistoryAction;
  /** Nome de quem fez. */
  actor: string;
  byCustomer: boolean;
  createdAt: string;
  details: HistoryDetails;
};

export type OrderDetail = Omit<OrderSummary, "customerName" | "totalCents" | "decision"> & {
  /** Contato e id só para dono e atendente. */
  customer: { name: string; id?: number; phone?: string };
  mileageKm: number;
  complaint: string;
  diagnosis: string;
  items: OrderItem[];
  photos: OrderPhoto[];
  decision: CustomerDecision | null;
  /** Dia até quando o orçamento vale. */
  validUntil: string | null;
  history: HistoryEntry[];
  /** O que quem está logado pode fazer agora. A regra vive na API e a tela só obedece. */
  allowed: { statuses: OrderStatus[]; items: boolean; changes: boolean };
  /** Não existe na resposta do mecânico. */
  totals?: Totals;
  /** Link ativo do cliente. Não existe na resposta do mecânico. */
  link?: { expiresAt: string; createdBy: string } | null;
  /** Só existe na resposta do dono. */
  margin?: Margin;
};

/** O token só aparece aqui, uma vez. O banco guarda o hash. */
export type NewLink = { token: string; expiresAt: string };

export type Dashboard = {
  open: number;
  awaitingApproval: number;
  ready: number;
  /** Ordens entregues neste mês. */
  delivered: number;
  revenueCents: number;
};

// ---------- Orçamento e página do cliente ----------

export type QuoteItem = {
  kind: ItemKind;
  description: string;
  quantityHundredths: number;
  unitPriceCents: number;
  discountCents: number;
  totalCents: number;
};

/** Tudo que sai no orçamento. O PDF e a versão para impressão usam estes mesmos dados. */
export type Quote = {
  number: number;
  shop: Shop;
  date: string;
  validUntil: string | null;
  customer: { name: string; phone: string };
  vehicle: Vehicle;
  mileageKm: number;
  complaint: string;
  items: QuoteItem[];
  totals: Totals;
  decision: CustomerDecision | null;
};

export type PublicOrder = {
  number: number;
  shop: Shop;
  /** Existe conta pública de demonstração: a página avisa que a oficina é fictícia. */
  isDemo: boolean;
  status: OrderStatus;
  vehicle: Omit<Vehicle, "id">;
  /** Vazio enquanto a oficina ainda está montando o orçamento. */
  items: QuoteItem[];
  totals: Totals | null;
  validUntil: string | null;
  /** Vai junto com a resposta, para o cliente só aprovar o que está lendo. */
  quoteVersion: number;
  canDecide: boolean;
  /** A validade do orçamento passou: dá para recusar, não para aprovar. */
  quoteExpired: boolean;
  decision: CustomerDecision | null;
  photos: Pick<OrderPhoto, "id" | "category" | "width" | "height">[];
};
