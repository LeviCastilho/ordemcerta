import type { HistoryAction, HistoryDetails } from "@ordemcerta/api/contracts";
import { describe, expect, it } from "vitest";
import { describeEntry } from "../src/lib/history";

const tell = (action: HistoryAction, details: HistoryDetails = {}) =>
  // formatMoney usa espaço que não quebra; aqui ele vira espaço comum para facilitar a leitura.
  describeEntry({
    id: 1,
    action,
    actor: "Rui",
    byCustomer: false,
    createdAt: "2026-01-01T12:00:00.000Z",
    details,
  }).replaceAll("\u00a0", " ");

const disc = { kind: "PART" as const, description: "Disco de freio", quantityHundredths: 200 };
const priced = { ...disc, unitPriceCents: 16_490, discountCents: 0 };

describe("histórico em palavras", () => {
  it("conta a mudança de status com os nomes que aparecem na tela", () => {
    expect(tell("STATUS_CHANGED", { fromStatus: "WAITING_PART", toStatus: "IN_PROGRESS" })).toBe(
      "mudou de “aguardando peça” para “em execução”",
    );
  });

  it("mostra o que mudou no item, com valor e desconto", () => {
    expect(tell("ITEM_ADDED", { item: priced })).toBe("incluiu 2 x Disco de freio a R$ 164,90");
    expect(
      tell("ITEM_CHANGED", { before: priced, item: { ...priced, discountCents: 2_500 } }),
    ).toBe(
      "trocou 2 x Disco de freio a R$ 164,90 por 2 x Disco de freio a R$ 164,90 com R$ 25,00 de desconto",
    );
  });

  it("sem os valores, que o mecânico não recebe, a frase continua inteira", () => {
    expect(tell("ITEM_REMOVED", { item: disc })).toBe("tirou 2 x Disco de freio");
    expect(tell("APPROVED")).toBe("aprovou o orçamento pelo link");
  });

  it("guarda o total que o cliente respondeu", () => {
    expect(tell("APPROVED", { totalCents: 71_360 })).toBe(
      "aprovou o orçamento de R$ 713,60 pelo link",
    );
    expect(tell("REFUSED", { totalCents: 71_360 })).toBe(
      "recusou o orçamento de R$ 713,60 pelo link",
    );
  });

  it("diz de quem para quem a ordem passou", () => {
    expect(tell("MECHANIC_CHANGED", { fromMechanic: null, toMechanic: "Téo" })).toBe(
      "passou a ordem para Téo",
    );
    expect(tell("MECHANIC_CHANGED", { fromMechanic: "Téo", toMechanic: "Ana" })).toBe(
      "passou a ordem de Téo para Ana",
    );
    expect(tell("MECHANIC_CHANGED", { fromMechanic: "Téo", toMechanic: null })).toBe(
      "tirou Téo da ordem",
    );
  });
});
