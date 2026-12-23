import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatMileage,
  formatMoment,
  formatMoney,
  formatPhone,
  formatPlate,
  formatQuantity,
} from "../src/format";
import { parsePhone } from "../src/phone";
import { parsePlate } from "../src/plate";

describe("placa", () => {
  it.each([
    ["abc-1234", "ABC1234"],
    ["ABC1D23", "ABC1D23"],
    [" abc 1d23 ", "ABC1D23"],
    ["Abc.1234", "ABC1234"],
  ])("%s vira %s", (typed, plate) => expect(parsePlate(typed)).toBe(plate));

  it.each(["", "ABC123", "ABC12345", "AB11234", "ABCD123", "1BC1234", "ABC1DD3", "ÁBC1234"])(
    "recusa %j",
    (typed) => expect(parsePlate(typed)).toBeNull(),
  );

  it("mostra hífen só no padrão antigo", () => {
    expect(formatPlate("ABC1234")).toBe("ABC-1234");
    expect(formatPlate("ABC1D23")).toBe("ABC1D23");
  });
});

describe("telefone", () => {
  it.each([
    ["(11) 91234-5678", "5511912345678"],
    ["11912345678", "5511912345678"],
    ["+55 11 91234-5678", "5511912345678"],
    ["011 91234 5678", "5511912345678"],
    ["(32) 3333-4444", "553233334444"],
    ["(55) 99123-4567", "5555991234567"],
  ])("%s", (typed, phone) => expect(parsePhone(typed)).toBe(phone));

  it.each(["", "912345678", "(00) 91234-5678", "(11) 81234-5678", "119123456789", "abc"])(
    "recusa %j",
    (typed) => expect(parsePhone(typed)).toBeNull(),
  );
});

describe("como os valores aparecem", () => {
  it("dinheiro, quantidade, quilometragem, telefone e data", () => {
    expect(formatMoney(123_450)).toBe("R$\u00a01.234,50");
    expect(formatQuantity(100)).toBe("1");
    expect(formatQuantity(150)).toBe("1,5");
    expect(formatQuantity(25)).toBe("0,25");
    expect(formatMileage(87_500)).toBe("87.500 km");
    expect(formatPhone("5511912345678")).toBe("(11) 91234-5678");
    expect(formatPhone("553233334444")).toBe("(32) 3333-4444");
    expect(formatDate("2026-12-23")).toBe("23/12/2026");
  });

  it("a hora é sempre a da oficina, em São Paulo", () => {
    expect(formatMoment("2026-03-11T01:05:00Z")).toBe("10/03/2026 às 22h05");
  });
});
