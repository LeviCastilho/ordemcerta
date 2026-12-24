import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";
import * as demo from "../prisma/demo-data";
import { readDataEnv } from "../src/env";
import { pendingMigrations, refreshDemo } from "../src/startup";
import { cleanDatabase, createTestApp, createUser, files, prisma, storage } from "./helpers";

describe("site e API no mesmo endereço", () => {
  let webDir: string;
  beforeAll(() => {
    webDir = mkdtempSync(path.join(tmpdir(), "ordemcerta-"));
    mkdirSync(path.join(webDir, "assets"));
    writeFileSync(path.join(webDir, "index.html"), "<title>OrdemCerta</title>");
    writeFileSync(path.join(webDir, "assets/app-123.js"), "1;");
  });
  afterAll(() => rmSync(webDir, { recursive: true }));

  it("entrega o index.html em qualquer rota da tela, sem guardar em cache", async () => {
    const app = createTestApp({ webDir });
    for (const route of ["/", "/entrar", "/os/um-token-qualquer"]) {
      const response = await app.get(route).expect(200);
      expect(response.text).toContain("OrdemCerta");
      expect(response.headers["cache-control"]).toBe("no-cache");
    }
  });

  it("guarda os assets por um ano, e o que não existe é 404 em vez de HTML", async () => {
    const app = createTestApp({ webDir });
    const asset = await app.get("/assets/app-123.js").expect(200);
    expect(asset.headers["cache-control"]).toContain("immutable");
    const missing = await app.get("/assets/antigo.js").expect(404);
    expect(missing.text).not.toContain("<title>");
  });

  it("não engole a API: sem sessão continua 401 em JSON", async () => {
    const response = await createTestApp({ webDir }).get("/api/orders").expect(401);
    expect(response.body.error.code).toBeTruthy();
  });

  it("a API espera a demonstração ficar pronta", async () => {
    let finish = () => {};
    const busy = new Promise<void>((resolve) => (finish = resolve));
    let answered = false;
    const request = createTestApp({ busy: () => busy })
      .get("/api/orders")
      .then(({ status }) => {
        answered = true;
        return status;
      });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(answered).toBe(false);
    finish();
    expect(await request).toBe(401);
  });
});

describe("pasta das fotos", () => {
  afterAll(() => vi.unstubAllEnvs());

  it('aceita "~/" como a pasta pessoal da conta', () => {
    vi.stubEnv("DATABASE_URL", inject("databaseUrl"));
    vi.stubEnv("UPLOAD_DIR", "~/fotos");
    expect(readDataEnv().UPLOAD_DIR).toBe(`${homedir()}/fotos`);
    vi.stubEnv("UPLOAD_DIR", "/dados/~antigo");
    expect(readDataEnv().UPLOAD_DIR).toBe("/dados/~antigo");
  });
});

describe("preparo do banco ao iniciar", { timeout: 90_000 }, () => {
  const url = inject("databaseUrl");
  beforeEach(() => cleanDatabase());

  it("não vê migration pendente em um banco em dia", async () => {
    expect(await pendingMigrations(prisma)).toEqual([]);
  });

  it("um único usuário real no banco impede qualquer mudança", async () => {
    await createUser("OWNER", { isDemo: true, createdAt: new Date("2026-01-01") });
    await createUser("OWNER");
    expect(await refreshDemo(url, storage)).toBe("skipped");
    expect(await prisma.user.count()).toBe(2);
    expect(await prisma.serviceOrder.count()).toBe(0);
  });

  it("se a montagem falha no meio, nada fica gravado", async () => {
    await prisma.shop.deleteMany();
    const full = { ...storage, save: () => Promise.reject(new Error("disco cheio")) };
    await expect(refreshDemo(url, full)).rejects.toThrow("disco cheio");
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.serviceOrder.count()).toBe(0);
    expect(await prisma.shop.count()).toBe(0);
  });

  it("recria a demonstração em dia novo ou sem as fotos, e só nesses casos", async () => {
    // 23h50 e 0h10 em São Paulo: vinte minutos, mas outro dia.
    const night = new Date("2026-03-11T02:50:00Z");
    const nextDay = new Date("2026-03-11T03:10:00Z");
    await prisma.shop.deleteMany();

    // Dois processos ligando juntos montam uma vez só.
    const both = [refreshDemo(url, storage, night), refreshDemo(url, storage, night)];
    expect((await Promise.all(both)).sort()).toEqual(["filled", "skipped"]);
    const orders = await prisma.serviceOrder.count();
    expect(orders).toBeGreaterThan(150);

    // O que o visitante deixa fica até o fim do dia.
    await prisma.shop.updateMany({ data: { name: "Nome trocado" } });
    await createUser("OWNER", { isDemo: true, createdAt: night });
    expect(await refreshDemo(url, storage, night)).toBe("filled");
    expect((await prisma.shop.findFirstOrThrow()).name).toBe("Nome trocado");

    expect(await refreshDemo(url, storage, nextDay)).toBe("reset");
    expect((await prisma.shop.findFirstOrThrow()).name).toBe(demo.shop.name);
    expect(await prisma.user.count()).toBe(demo.accounts.length);
    expect(await prisma.serviceOrder.count()).toBe(orders);
    const { _min } = await prisma.serviceOrder.aggregate({ _min: { id: true } });
    expect(_min.id).toBe(1001);

    // Uma publicação apagou a pasta das fotos.
    files.clear();
    expect(await refreshDemo(url, storage, nextDay)).toBe("reset");
    expect(files.size).toBe(2 * (await prisma.serviceOrderPhoto.count()));

    expect(await refreshDemo(url, storage, nextDay)).toBe("filled");
  });
});
