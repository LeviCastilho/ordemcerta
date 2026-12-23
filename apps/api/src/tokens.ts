import { createHash, randomBytes } from "node:crypto";

/** 256 bits aleatórios: ninguém chega à ordem de outra pessoa tentando endereços. */
export const newToken = (): string => randomBytes(32).toString("base64url");

export const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");
