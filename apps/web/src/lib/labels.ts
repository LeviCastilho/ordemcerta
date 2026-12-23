import type { ItemKind, PhotoCategory, Role } from "@ordemcerta/api/contracts";

export const ROLE: Record<Role, string> = {
  OWNER: "Dono",
  ATTENDANT: "Atendente",
  MECHANIC: "Mecânico",
};

/** O que cada via do talão mostra. É a mesma regra que a API aplica. */
export const VIA: Record<Role, string> = {
  OWNER: "Via do dono: tudo, com custo interno e margem.",
  ATTENDANT: "Via do atendente: clientes, ordens e orçamentos, sem custo interno nem margem.",
  MECHANIC: "Via do mecânico: só as suas ordens, sem valores.",
};

export const KIND: Record<ItemKind, string> = { PART: "Peças", LABOR: "Mão de obra" };

export const PHOTO: Record<PhotoCategory, string> = {
  BEFORE: "Antes do serviço",
  DURING: "Durante o serviço",
  AFTER: "Depois do serviço",
};
