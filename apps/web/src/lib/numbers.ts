/** Leitura do que a pessoa digita. O que vai para a API é sempre número inteiro. */

/** "1.234,50", "1234,5", "50.00" e "R$ 50" viram centavos. Null se não for um valor. */
export function parseMoney(text: string): number | null {
  const clean = text.replace(/[R$\s]/g, "");
  if (!/^(\d{1,3}(\.\d{3})+(,\d{1,2})?|\d+([.,]\d{1,2})?)$/.test(clean)) return null;
  const plain = /\.\d{3}/.test(clean) ? clean.replaceAll(".", "") : clean;
  return Math.round(Number(plain.replace(",", ".")) * 100);
}

/** "1,5" vira 150 centésimos. Null se não for uma quantidade. */
export function parseQuantity(text: string): number | null {
  const clean = text.trim();
  return /^\d+([.,]\d{1,2})?$/.test(clean)
    ? Math.round(Number(clean.replace(",", ".")) * 100)
    : null;
}

/** "87.500" vira 87500. Null se não for um número inteiro. */
export function parseInteger(text: string): number | null {
  const clean = text.trim();
  return /^(\d+|\d{1,3}(\.\d{3})+)$/.test(clean) ? Number(clean.replaceAll(".", "")) : null;
}

/**
 * Lê um campo do formulário. Vazio vale `empty`. O que não for número segue como a
 * pessoa digitou: a API recusa e aponta o campo, em vez de o erro sumir em silêncio.
 */
export function numberOf(
  form: FormData,
  name: string,
  parse: (text: string) => number | null,
  empty: number | null = null,
): number | string | null {
  const text = String(form.get(name) ?? "").trim();
  return text === "" ? empty : (parse(text) ?? text);
}

const plain = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, useGrouping: false });
/** 18990 vira "189,90", para preencher o campo na edição. */
export const moneyInput = (cents: number | null | undefined): string =>
  cents === null || cents === undefined ? "" : plain.format(cents / 100);
