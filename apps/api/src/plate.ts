/** Padrão antigo (ABC1234) e Mercosul (ABC1D23). */
const PLATE = /^[A-Z]{3}\d[A-Z\d]\d{2}$/;

/** Só letras e números, em maiúsculas: é assim que a placa fica no banco e é procurada. */
export const normalizePlate = (raw: string): string => raw.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Devolve a placa normalizada, ou null se não estiver em nenhum dos dois padrões. */
export function parsePlate(raw: string): string | null {
  const plate = normalizePlate(raw);
  return PLATE.test(plate) ? plate : null;
}
