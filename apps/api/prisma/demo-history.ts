import { type DemoOrder, labor, oilChange, part } from "./demo-data";

/** Três meses de movimento por trás das ordens de hoje. Também é tudo inventado. */

type Model = [make: string, model: string, year: number];

const models: Model[] = [
  ["Fiat", "Argo", 2020],
  ["Volkswagen", "Gol 1.6", 2014],
  ["Chevrolet", "Onix", 2018],
  ["Hyundai", "HB20S", 2016],
  ["Ford", "Fiesta", 2013],
  ["Renault", "Sandero", 2017],
  ["Toyota", "Etios", 2016],
  ["Fiat", "Palio", 2011],
  ["Honda", "Fit", 2015],
  ["Volkswagen", "Polo", 2019],
  ["Chevrolet", "Prisma", 2015],
  ["Nissan", "March", 2014],
  ["Fiat", "Toro", 2021],
  ["Volkswagen", "Saveiro", 2017],
  ["Ford", "EcoSport", 2012],
  ["Chevrolet", "S10", 2016],
  ["Peugeot", "208", 2018],
];
const colors = ["Branco", "Prata", "Preto", "Cinza", "Vermelho", "Azul", "Branco"];

const firstNames = [
  ...["Adriana", "Bruno", "Cláudia", "Diego", "Eliane", "Fabrício", "Glória", "Henrique"],
  ...["Ingrid", "Jair", "Kátia", "Lauro", "Mônica", "Nelson", "Olga", "Paulo"],
  ...["Raquel", "Sandro", "Teresa", "Valdir", "Yasmin"],
];
const lastNames = [
  ...["Barcelos", "Cordeiro", "Damasceno", "Esteves", "Figueira", "Galvão", "Horta"],
  ...["Junqueira", "Leal", "Machado", "Neves", "Queiroz", "Rezende", "Silveira"],
  ...["Toledo", "Vasques"],
];

const companies = [
  { name: "Distribuidora Boa Rota", note: "Frota de entrega. Nota sempre no nome da empresa." },
  { name: "Escola Girassol", note: "Van escolar: só pode parar no sábado." },
  { name: "Floricultura Jasmim", note: "Avisar antes das 7h, por causa das entregas." },
  { name: "Construtora Prumo", note: "Orçamento acima de R$ 1.000 passa pelo financeiro." },
  { name: "Lavanderia Bem Passada", note: "" },
];
const vans: Model[] = [
  ["Fiat", "Fiorino", 2019],
  ["Renault", "Master", 2017],
  ["Fiat", "Strada", 2020],
];

/** Placa com início X, Y ou Z, que nunca foi distribuída no Brasil. */
function plate(index: number): string {
  const pick = (letters: string, step: number) =>
    letters[Math.floor(index / step) % letters.length]!;
  const number = String((index * 271 + 113) % 1_000).padStart(3, "0");
  const letters = pick("XYZ", 1) + pick("JSUWBF", 3) + pick("ACDEGHKMNPRT", 18);
  return `${letters}${index % 10}${"ABCDEFGHIJ"[index % 10]!}${number.slice(1)}`;
}

let vehicleCount = 0;
function vehicle([make, model, year]: Model) {
  const index = vehicleCount++;
  return { plate: plate(index), make, model, year, color: colors[index % colors.length]! };
}

export const regulars = [
  ...companies.map((company) => ({ ...company, vehicles: vans.map(vehicle) })),
  ...Array.from({ length: 105 }, (_, index) => ({
    name: `${firstNames[index % firstNames.length]!} ${lastNames[(index * 5) % lastNames.length]!}`,
    note: index % 9 === 4 ? "Prefere contato por mensagem." : "",
    vehicles: [vehicle(models[index % models.length]!)],
  })),
];

type Job = Pick<DemoOrder, "complaint" | "diagnosis" | "items">;

const jobs: Job[] = [
  {
    complaint: "Troca de óleo, vou pegar estrada no fim de semana.",
    diagnosis: "Óleo e filtro trocados. Correias e mangueiras sem trinca.",
    items: oilChange,
  },
  {
    complaint: "Freio chiando de manhã.",
    diagnosis: "Pastilhas dianteiras com 2 mm. Discos na medida.",
    items: [
      part("Pastilha de freio dianteira, jogo", 1, 198, 118),
      labor("Troca das pastilhas", 1, 120, 45),
    ],
  },
  {
    complaint: "Volante puxando depois de um buraco.",
    diagnosis: "Alinhamento fora e uma roda com peso solto.",
    items: [labor("Alinhamento e balanceamento", 1, 140, 55)],
  },
  {
    complaint: "Barulho na frente quando viro o volante.",
    diagnosis: "Homocinética do lado esquerdo com folga e coifa rasgada.",
    items: [
      part("Junta homocinética", 1, 268, 164),
      part("Kit de coifa", 1, 58, 27),
      labor("Troca da homocinética", 2, 120, 45),
    ],
  },
  {
    complaint: "Carro morrendo na marcha lenta.",
    diagnosis: "Corpo de borboleta sujo e velas no fim.",
    items: [
      part("Vela de ignição", 4, 34, 18),
      labor("Limpeza do corpo de borboleta", 1, 120, 45),
      labor("Troca das velas", 0.5, 120, 45),
    ],
  },
  {
    complaint: "Revisão antes das férias.",
    diagnosis: "Filtros vencidos e palhetas ressecadas. O resto está em dia.",
    items: [
      ...oilChange,
      part("Filtro de ar", 1, 54, 27),
      part("Filtro de cabine", 1, 62, 30),
      part("Par de palhetas", 1, 79.9, 41),
      labor("Revisão com 30 itens conferidos", 1.5, 120, 45),
    ],
  },
  {
    complaint: "Suspensão batendo em rua de paralelepípedo.",
    diagnosis: "Bieletas com folga e batentes gastos.",
    items: [
      part("Bieleta da barra estabilizadora", 2, 89, 47),
      part("Kit de batente e coifa", 2, 96, 52),
      labor("Troca de bieletas e batentes", 2.5, 120, 45),
    ],
  },
  {
    complaint: "Luz da injeção acesa.",
    diagnosis: "Sonda lambda sem leitura. Falha apagada depois da troca.",
    items: [
      part("Sonda lambda", 1, 385, 246),
      labor("Diagnóstico com scanner", 1, 120, 40),
      labor("Troca da sonda", 0.5, 120, 45),
    ],
  },
  {
    complaint: "Ar-condicionado não gela no trânsito.",
    diagnosis: "Carga de gás baixa e filtro sujo. Sem vazamento.",
    items: [
      part("Filtro de cabine", 1, 62, 30),
      labor("Carga de gás do ar-condicionado", 1, 190, 85),
    ],
  },
  {
    complaint: "Embreagem patinando na subida.",
    diagnosis: "Disco no fim da vida. Volante do motor sem marcas.",
    items: [
      part("Kit de embreagem", 1, 690, 458),
      labor("Troca do kit de embreagem", 4.5, 120, 45, 40),
    ],
  },
  {
    complaint: "Vidro do motorista não sobe.",
    diagnosis: "Máquina do vidro quebrada.",
    items: [
      part("Máquina do vidro elétrico", 1, 235, 142),
      labor("Troca da máquina do vidro", 1.5, 120, 45),
    ],
  },
  {
    complaint: "Mancha de óleo na garagem.",
    diagnosis: "Junta da tampa de válvulas vazando.",
    items: [
      part("Junta da tampa de válvulas", 1, 72, 35),
      labor("Troca da junta e limpeza", 1.5, 120, 45),
    ],
  },
  {
    complaint: "Quatro pneus carecas.",
    diagnosis: "Desgaste por igual. Suspensão em ordem.",
    items: [
      part("Pneu 185/65 R15", 4, 412, 318, 90),
      labor("Alinhamento e balanceamento", 1, 140, 55),
    ],
  },
];

const mechanics = ["Tonho Siqueira", "Rita Falcão", "Beto Camargo"] as const;
/** Uma ordem entregue a cada quatro horas de oficina aberta. */
const HOURS_BETWEEN = 4;
const TOTAL = 190;

const fleet = regulars.flatMap(({ vehicles }) => vehicles);

/** Da mais antiga para a mais nova. */
export const history: DemoOrder[] = Array.from({ length: TOTAL }, (_, index) => {
  // 37 não divide o total de carros, então a frota inteira passa antes de alguém voltar.
  const car = fleet[(index * 37) % fleet.length]!;
  const visit = Math.floor(index / fleet.length);
  const refused = index % 23 === 9;
  return {
    ...jobs[(index * 5 + visit) % jobs.length]!,
    plate: car.plate,
    status: refused ? ("CANCELED" as const) : ("DELIVERED" as const),
    refused,
    hoursAgo: 11 + (TOTAL - 1 - index) * HOURS_BETWEEN + ((index * 7) % 5) * 0.6,
    mechanic: mechanics[index % mechanics.length]!,
    mileageKm: (2026 - car.year) * 11_300 + ((index * 37) % fleet.length) * 61 + visit * 2_870,
  };
});
