import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Onde as fotos ficam. Para usar um serviço compatível com S3, escreva outra
 * implementação destas três funções e troque em server.ts. Nada mais muda.
 */
export type PhotoStorage = {
  save(key: string, data: Buffer): Promise<void>;
  read(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
};

/** Pasta local, para desenvolvimento e para servidor único. */
export function folderStorage(directory: string): PhotoStorage {
  // As chaves são sempre geradas pela API, nunca vêm de quem enviou o arquivo.
  const fileOf = (key: string) => path.join(directory, key);
  return {
    async save(key, data) {
      await mkdir(directory, { recursive: true });
      await writeFile(fileOf(key), data);
    },
    read: (key) => readFile(fileOf(key)),
    remove: (key) => rm(fileOf(key), { force: true }),
  };
}
