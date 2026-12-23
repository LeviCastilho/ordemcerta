import { describe, expect, it } from "vitest";
import { marginOf, totalOf, totalsOf } from "../src/money";

const item = (
  kind: "PART" | "LABOR",
  quantityHundredths: number,
  unitPriceCents: number,
  discountCents = 0,
) => ({ kind, quantityHundredths, unitPriceCents, discountCents });

describe("total de um item", () => {
  it.each([
    ["uma peça", 100, 18_990, 0, 18_990],
    ["quatro velas", 400, 3_250, 0, 13_000],
    ["uma hora e meia", 150, 12_000, 0, 18_000],
    ["3,5 litros com desconto", 350, 4_890, 1_115, 16_000],
    ["cortesia", 100, 0, 0, 0],
    ["desconto do valor inteiro", 200, 5_000, 10_000, 0],
  ])("%s", (_name, quantity, unitPrice, discount, total) => {
    expect(totalOf(item("PART", quantity, unitPrice, discount))).toBe(total);
  });

  it("meio centavo arredonda para cima e menos que isso, para baixo", () => {
    // 1,25 x R$ 0,02 = 2,5 centavos.
    expect(totalOf(item("PART", 125, 2))).toBe(3);
    // 0,33 x R$ 10,01 = 330,33 centavos.
    expect(totalOf(item("PART", 33, 1_001))).toBe(330);
  });

  it("não herda o erro do ponto flutuante", () => {
    // Em ponto flutuante, 1,1 x 1,1 dá 1,2100000000000002 e 0,07 x 100 dá 7,000000000000001.
    expect(totalOf(item("PART", 110, 110))).toBe(121);
    expect(totalOf(item("PART", 7, 10_000))).toBe(700);
    // O maior item aceito ainda cabe em um número inteiro exato.
    expect(totalOf(item("PART", 99_999, 9_999_999))).toBe(9_999_899_000);
  });
});

describe("total da ordem com peças e mão de obra", () => {
  const items = [
    item("PART", 200, 18_990, 1_980),
    item("PART", 350, 4_890),
    item("LABOR", 150, 12_000, 2_000),
    item("LABOR", 100, 8_000),
  ];

  it("soma cada tipo já com desconto", () => {
    expect(totalsOf(items)).toEqual({
      partsCents: 36_000 + 17_115,
      laborCents: 16_000 + 8_000,
      discountCents: 3_980,
      totalCents: 77_115,
    });
  });

  it("sem itens, tudo é zero", () => {
    expect(totalsOf([])).toEqual({
      partsCents: 0,
      laborCents: 0,
      discountCents: 0,
      totalCents: 0,
    });
  });
});

describe("margem", () => {
  it("desconta o custo e avisa quantos itens estão sem ele", () => {
    const items = [
      { ...item("PART", 200, 18_990, 1_980), unitCostCents: 11_000 },
      { ...item("LABOR", 150, 12_000), unitCostCents: 4_000 },
      { ...item("PART", 100, 5_000), unitCostCents: null },
      { ...item("PART", 100, 1_000), unitCostCents: 0 },
    ];
    expect(marginOf(items)).toEqual({
      costCents: 22_000 + 6_000,
      marginCents: 36_000 + 18_000 + 5_000 + 1_000 - 28_000,
      itemsWithoutCost: 1,
    });
  });
});
