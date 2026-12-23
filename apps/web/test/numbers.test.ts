import { describe, expect, it } from "vitest";
import { moneyInput, numberOf, parseInteger, parseMoney, parseQuantity } from "../src/lib/numbers";

describe("leitura do que a pessoa digita", () => {
  it.each([
    ["1.234,50", 123_450],
    ["1234,5", 123_450],
    ["50.00", 5_000],
    ["R$ 50", 5_000],
    ["1.234", 123_400],
    ["0,29", 29],
    ["1.005,10", 100_510],
  ])("dinheiro: %s vira %i centavos", (text, cents) => {
    expect(parseMoney(text)).toBe(cents);
  });

  it.each(["", "abc", "-5", "1,234,50", "1.23,4", "12,345", "5 reais"])(
    "dinheiro: recusa %j em vez de adivinhar",
    (text) => {
      expect(parseMoney(text)).toBeNull();
    },
  );

  it("quantidade aceita meia hora e meio litro, com no máximo duas casas", () => {
    expect(parseQuantity("1,5")).toBe(150);
    expect(parseQuantity("0.25")).toBe(25);
    expect(parseQuantity("2")).toBe(200);
    expect(parseQuantity("1,555")).toBeNull();
  });

  it("quilometragem aceita ponto de milhar, mas não número quebrado", () => {
    expect(parseInteger("87.500")).toBe(87_500);
    expect(parseInteger("87500")).toBe(87_500);
    expect(parseInteger("87,5")).toBeNull();
    expect(parseInteger("8.75")).toBeNull();
  });

  it("o valor que preenche o campo na edição volta igual", () => {
    for (const cents of [0, 5, 100, 18_990, 1_234_567]) {
      expect(parseMoney(moneyInput(cents))).toBe(cents);
    }
    expect(moneyInput(null)).toBe("");
    expect(moneyInput(undefined)).toBe("");
  });

  it("campo vazio e campo errado chegam diferentes na API", () => {
    const form = new FormData();
    form.set("vazio", " ");
    form.set("errado", "dez");
    form.set("certo", "10");
    expect(numberOf(form, "vazio", parseMoney, 0)).toBe(0);
    expect(numberOf(form, "vazio", parseMoney)).toBeNull();
    expect(numberOf(form, "errado", parseMoney)).toBe("dez");
    expect(numberOf(form, "certo", parseMoney)).toBe(1_000);
  });
});
