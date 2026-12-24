import type { ItemKind, OrderStatus, PhotoCategory, Role } from "../src/contracts";
import type { Drawing } from "./demo-photos";

/** Tudo aqui é inventado: oficina, equipe, clientes, preços e defeitos. */

export const shop = {
  name: "Oficina Quatro Vias",
  address: "Rua das Bielas, 44, Vila Câmbio",
  phone: "",
};

type Account = { name: string; role: Role; email: string; password: string | null };

/** As três primeiras contas estão no README. As outras não têm senha: só recebem ordens. */
export const accounts: Account[] = [
  {
    name: "Ivo Fontes",
    role: "OWNER",
    email: "dono@demo.example",
    password: "demo-dono-oficina",
  },
  {
    name: "Davi Moura",
    role: "ATTENDANT",
    email: "atendente@demo.example",
    password: "demo-atendente-oficina",
  },
  {
    name: "Tonho Siqueira",
    role: "MECHANIC",
    email: "mecanico@demo.example",
    password: "demo-mecanico-oficina",
  },
  { name: "Rita Falcão", role: "MECHANIC", email: "rita@demo.example", password: null },
  { name: "Beto Camargo", role: "MECHANIC", email: "beto@demo.example", password: null },
];

const car = (plate: string, make: string, model: string, year: number, color: string) => ({
  plate,
  make,
  model,
  year,
  color,
});

/**
 * O DDD 00 não existe, e nenhuma placa começada em X, Y ou Z foi distribuída no
 * Brasil: nada disto pertence a alguém de verdade.
 */
export const customers = [
  { name: "Marina Alves", vehicles: [car("XQA4B17", "Fiat", "Uno Way", 2012, "Branco")] },
  { name: "João Conceição", vehicles: [car("ZKD4821", "Volkswagen", "Gol 1.0", 2010, "Prata")] },
  { name: "Beatriz Lima", vehicles: [car("YTR9C02", "Chevrolet", "Onix LT", 2019, "Vermelho")] },
  { name: "Sebastião Nunes", vehicles: [car("XNE7730", "Ford", "Ka", 2015, "Preto")] },
  { name: "Carla Prado", vehicles: [car("ZAB3F65", "Hyundai", "HB20", 2021, "Cinza")] },
  { name: "Wesley Araújo", vehicles: [car("YHC2096", "Honda", "Civic", 2014, "Preto")] },
  { name: "Heloísa Tavares", vehicles: [car("XVM0J48", "Renault", "Kwid", 2020, "Laranja")] },
  {
    name: "Padaria Dona Zefa",
    note: "Dois carros de entrega. Prefere deixar no fim da tarde.",
    vehicles: [
      car("YPD6A31", "Fiat", "Fiorino", 2018, "Branco"),
      car("ZPZ1508", "Fiat", "Strada", 2016, "Branco"),
    ],
  },
  { name: "Osvaldo Brandão", vehicles: [car("XRT5D90", "Toyota", "Corolla", 2017, "Prata")] },
  { name: "Lívia Duarte", vehicles: [car("ZLD8G24", "Jeep", "Renegade", 2019, "Verde")] },
  { name: "Nando Vieira", vehicles: [car("YNV3347", "Volkswagen", "Fox", 2011, "Azul")] },
  { name: "Priscila Rocha", vehicles: [car("XPR6612", "Chevrolet", "Corsa", 2008, "Prata")] },
  { name: "Geraldo Assis", vehicles: [car("ZGA0915", "Volkswagen", "Kombi", 2009, "Branca")] },
];

type Item = {
  kind: ItemKind;
  description: string;
  quantityHundredths: number;
  unitPriceCents: number;
  discountCents: number;
  unitCostCents: number | null;
};

const item =
  (kind: ItemKind) =>
  (
    description: string,
    quantity: number,
    price: number,
    cost: number | null,
    discount = 0,
  ): Item => ({
    kind,
    description,
    quantityHundredths: Math.round(quantity * 100),
    unitPriceCents: Math.round(price * 100),
    unitCostCents: cost === null ? null : Math.round(cost * 100),
    discountCents: Math.round(discount * 100),
  });
export const part = item("PART");
export const labor = item("LABOR");

export type DemoOrder = {
  plate: string;
  status: OrderStatus;
  /** Horas de oficina aberta desde a última mudança. */
  hoursAgo: number;
  /** A ordem voltou para rascunho ou foi cancelada depois de o cliente recusar. */
  refused?: boolean;
  mechanic: "Tonho Siqueira" | "Rita Falcão" | "Beto Camargo" | null;
  mileageKm: number;
  complaint: string;
  diagnosis: string;
  items: Item[];
  photos?: { drawing: Drawing; category: PhotoCategory; visible: boolean }[];
};

export const oilChange = [
  part("Óleo de motor 5W30 sintético, litro", 3.5, 54.9, 33),
  part("Filtro de óleo", 1, 42.9, 22),
  labor("Troca de óleo e filtro", 0.5, 120, 45),
];

/** Da mais antiga para a mais nova, para os números da ordem acompanharem as datas. */
export const orders: DemoOrder[] = [
  {
    plate: "XQA4B17",
    status: "DELIVERED",
    hoursAgo: 330,
    mechanic: "Tonho Siqueira",
    mileageKm: 91_480,
    complaint: "Está na hora de trocar o óleo.",
    diagnosis: "Óleo vencido. Pastilhas dianteiras com meia vida, conferir na próxima.",
    items: oilChange,
  },
  {
    plate: "XRT5D90",
    status: "DELIVERED",
    hoursAgo: 190,
    mechanic: "Rita Falcão",
    mileageKm: 78_200,
    complaint: "Ar-condicionado com cheiro ruim.",
    diagnosis: "Filtro de cabine entupido.",
    items: [part("Filtro de cabine", 1, 64, 31), labor("Limpeza do ar-condicionado", 1, 130, 50)],
  },
  {
    plate: "YPD6A31",
    status: "DELIVERED",
    hoursAgo: 112,
    mechanic: "Tonho Siqueira",
    mileageKm: 143_900,
    complaint: "Farol direito queimado e limpador riscando o vidro.",
    diagnosis: "Trocar as duas lâmpadas juntas, para a luz ficar igual.",
    items: [
      part("Lâmpada H4", 2, 28, 12),
      part("Par de palhetas", 1, 79.9, 41),
      labor("Troca das lâmpadas e palhetas", 0.5, 120, 45),
    ],
  },
  {
    plate: "XPR6612",
    status: "CANCELED",
    hoursAgo: 88,
    refused: true,
    mechanic: "Rita Falcão",
    mileageKm: 212_600,
    complaint: "Soltando fumaça branca e baixando água.",
    diagnosis: "Junta do cabeçote queimada. Precisa de retífica.",
    items: [
      part("Jogo de juntas do motor", 1, 318, 196),
      part("Aditivo de radiador, litro", 2, 34.9, 18),
      labor("Retífica do cabeçote", 1, 780, 560),
      labor("Remontagem do motor", 9, 120, 45),
    ],
  },
  {
    plate: "ZLD8G24",
    status: "AWAITING_APPROVAL",
    hoursAgo: 84,
    mechanic: "Rita Falcão",
    mileageKm: 64_350,
    complaint: "Barulho seco ao passar em lombada.",
    diagnosis: "Buchas da bandeja dianteira ressecadas dos dois lados.",
    items: [
      part("Kit de buchas da bandeja", 2, 172, 104),
      labor("Troca das buchas", 2.5, 120, 45),
      labor("Alinhamento e balanceamento", 1, 140, 55),
    ],
  },
  {
    plate: "ZGA0915",
    status: "DELIVERED",
    hoursAgo: 71,
    mechanic: "Tonho Siqueira",
    mileageKm: 187_020,
    complaint: "Motor falhando quando está frio.",
    diagnosis: "Velas gastas e cabos com fuga de corrente.",
    items: [
      part("Vela de ignição", 4, 32.5, 17),
      part("Jogo de cabos de vela", 1, 118, 66, 8),
      labor("Troca de velas e cabos", 1, 120, 45),
    ],
  },
  {
    plate: "ZAB3F65",
    status: "DELIVERED",
    hoursAgo: 47,
    mechanic: "Rita Falcão",
    mileageKm: 40_110,
    complaint: "Revisão dos 40 mil quilômetros.",
    diagnosis: "Tudo dentro do esperado. Pneus dianteiros para trocar em breve.",
    items: [
      ...oilChange,
      part("Filtro de ar", 1, 58, 29),
      part("Filtro de combustível", 1, 46.5, 24),
      labor("Revisão com 30 itens conferidos", 1.5, 120, 45, 20),
    ],
  },
  {
    plate: "YNV3347",
    status: "DELIVERED",
    hoursAgo: 26,
    mechanic: "Tonho Siqueira",
    mileageKm: 158_740,
    complaint: "Não pega de manhã, só no tranco.",
    diagnosis: "Bateria não segura carga. Alternador está bom.",
    items: [part("Bateria 60 Ah", 1, 489, 352), labor("Teste de carga e instalação", 0.5, 120, 45)],
  },
  {
    plate: "YHC2096",
    status: "DRAFT",
    hoursAgo: 9,
    refused: true,
    mechanic: "Rita Falcão",
    mileageKm: 121_300,
    complaint: "Traseira batendo e carro balançando na estrada.",
    diagnosis: "Amortecedores traseiros vazando. Dianteiros ainda seguram.",
    items: [
      part("Amortecedor traseiro", 2, 412, 279),
      part("Amortecedor dianteiro", 2, 468, 318),
      labor("Troca dos quatro amortecedores", 4, 120, 45),
    ],
  },
  {
    plate: "XNE7730",
    status: "WAITING_PART",
    hoursAgo: 7,
    mechanic: "Tonho Siqueira",
    mileageKm: 98_650,
    complaint: "Esquentando no trânsito.",
    diagnosis: "Radiador furado na parte de baixo. Ventoinha funcionando.",
    items: [
      part("Radiador", 1, 640, 428),
      part("Aditivo de radiador, litro", 3, 34.9, 18),
      labor("Troca do radiador e sangria", 2.5, 120, 45),
    ],
  },
  {
    plate: "ZPZ1508",
    status: "AWAITING_APPROVAL",
    hoursAgo: 6,
    mechanic: "Tonho Siqueira",
    mileageKm: 166_080,
    complaint: "Puxando para a direita.",
    diagnosis: "Pneus dianteiros gastos por dentro, sinal de alinhamento vencido.",
    items: [
      part("Pneu 175/70 R14", 2, 349, 268, 38),
      labor("Alinhamento e balanceamento", 1, 140, 55),
    ],
  },
  {
    plate: "XRT5D90",
    status: "READY",
    hoursAgo: 4,
    mechanic: "Tonho Siqueira",
    mileageKm: 79_640,
    complaint: "Assobio quando freia.",
    diagnosis: "Pastilhas dianteiras no fim. Discos ainda na medida.",
    items: [
      part("Pastilha de freio dianteira, jogo", 1, 236, 148),
      part("Fluido de freio DOT 4, 500 ml", 1, 38.9, 21),
      labor("Troca das pastilhas", 1, 120, 45),
    ],
    photos: [
      { drawing: "wornPad", category: "BEFORE", visible: true },
      { drawing: "newPad", category: "AFTER", visible: true },
    ],
  },
  {
    plate: "YPD6A31",
    status: "IN_PROGRESS",
    hoursAgo: 3.5,
    mechanic: "Rita Falcão",
    mileageKm: 144_870,
    complaint: "Embreagem alta e marcha arranhando.",
    diagnosis: "Disco de embreagem no rebite.",
    items: [
      part("Kit de embreagem", 1, 720, 489),
      part("Óleo de câmbio, litro", 2, 48, 29),
      labor("Troca do kit de embreagem", 4.5, 120, 45),
    ],
  },
  {
    plate: "ZGA0915",
    status: "DELIVERED",
    hoursAgo: 3,
    mechanic: "Rita Falcão",
    mileageKm: 187_430,
    complaint: "Porta de correr travando.",
    diagnosis: "Roldana do trilho de baixo quebrada.",
    items: [
      part("Roldana da porta de correr", 1, 74, 38),
      labor("Troca da roldana e lubrificação", 1, 120, 45),
    ],
  },
  {
    plate: "YTR9C02",
    status: "READY",
    hoursAgo: 2.2,
    mechanic: "Rita Falcão",
    mileageKm: 58_900,
    complaint: "Luz de óleo acendeu no painel.",
    diagnosis: "Nível baixo, sem vazamento. Troca feita antes do prazo.",
    items: oilChange,
  },
  {
    plate: "ZKD4821",
    status: "IN_PROGRESS",
    hoursAgo: 1.6,
    mechanic: "Tonho Siqueira",
    mileageKm: 132_410,
    complaint: "Quero trocar a correia antes de viajar.",
    diagnosis: "Correia com trincas. Bomba d'água com folga, melhor trocar junto.",
    items: [
      part("Kit de correia dentada", 1, 289, 178),
      part("Bomba d'água", 1, 214, null),
      part("Aditivo de radiador, litro", 2, 34.9, 18),
      labor("Troca da correia e da bomba", 3.5, 120, 45, 30),
    ],
    photos: [{ drawing: "crackedBelt", category: "DURING", visible: true }],
  },
  {
    plate: "XVM0J48",
    status: "APPROVED",
    hoursAgo: 1.1,
    mechanic: "Tonho Siqueira",
    mileageKm: 47_260,
    complaint: "Ar gelando pouco.",
    diagnosis: "Gás baixo, com vazamento na conexão do condensador.",
    items: [
      part("Anel de vedação do condensador", 2, 9.5, 3),
      labor("Conserto do vazamento e carga de gás", 1.5, 160, 70),
    ],
  },
  {
    plate: "XQA4B17",
    status: "AWAITING_APPROVAL",
    hoursAgo: 0.6,
    mechanic: "Tonho Siqueira",
    mileageKm: 97_215,
    complaint: "Barulho de ferro quando freia, e o pedal está baixo.",
    diagnosis: "Pastilhas no fim e discos riscados. Fluido escuro.",
    items: [
      part("Pastilha de freio dianteira, jogo", 1, 189.9, 112),
      part("Disco de freio dianteiro", 2, 164.9, 98),
      part("Fluido de freio DOT 4, 500 ml", 1, 38.9, 21),
      labor("Troca das pastilhas e dos discos", 1.5, 120, 45, 25),
    ],
    photos: [
      { drawing: "wornPad", category: "BEFORE", visible: true },
      { drawing: "scratchedDisc", category: "BEFORE", visible: true },
    ],
  },
  {
    plate: "ZAB3F65",
    status: "DRAFT",
    hoursAgo: 0.2,
    mechanic: null,
    mileageKm: 41_020,
    complaint: "Vibração no volante acima de 80 por hora.",
    diagnosis: "",
    items: [],
  },
];
