import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { folderStorage } from "../src/storage";
import {
  actAs,
  cleanDatabase,
  createOrder,
  createTestApp,
  files,
  prisma,
  type Person,
} from "./helpers";

const app = createTestApp();
let attendant: Person;
let mechanic: Person;
let orderId: number;
let jpeg: Buffer;

beforeAll(async () => {
  // Deitada na memória, com a marca de "girar 90 graus" e a localização, como sai do celular.
  jpeg = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#c0262d" } })
    .withExif({
      IFD0: { Model: "Celular de teste" },
      IFD3: { GPSLatitudeRef: "S", GPSLatitude: "23/1 33/1 0/1" },
    })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
});

beforeEach(async () => {
  await cleanDatabase();
  attendant = await actAs(app, "ATTENDANT");
  mechanic = await actAs(app, "MECHANIC");
  orderId = (await createOrder({ status: "IN_PROGRESS", mechanicId: mechanic.id })).id;
});

const upload = (
  person: Person,
  photos: (Buffer | { data: Buffer; name: string; type: string })[],
  category = "BEFORE",
  id = orderId,
) => {
  const request = app.post(`/api/orders/${id}/photos`).set("cookie", person.cookie);
  request.field("category", category);
  for (const photo of photos) {
    const { data, name, type } = Buffer.isBuffer(photo)
      ? { data: photo, name: "IMG_0001.jpg", type: "image/jpeg" }
      : photo;
    request.attach("photos", data, { filename: name, contentType: type });
  }
  return request;
};

const photosOf = async (person: Person) => (await person.get(`/orders/${orderId}`)).body.photos;

describe("enviar", () => {
  it("vira WebP com nome aleatório, na posição certa e sem a localização", async () => {
    const original = { data: jpeg, name: "../../casa da Marina.jpg", type: "image/jpeg" };
    expect((await sharp(jpeg).metadata()).exif?.toString("latin1")).toContain("Celular");
    expect((await upload(mechanic, [original])).status).toBe(201);

    const [photo] = await photosOf(mechanic);
    expect(photo).toMatchObject({ category: "BEFORE", width: 40, height: 60 });
    expect([...files.keys()].every((key) => /^[0-9a-f]{32}-(full|thumb)\.webp$/.test(key))).toBe(
      true,
    );

    const response = await mechanic.get(`/orders/${orderId}/photos/${photo.id}/full`);
    expect(response.headers).toMatchObject({
      "content-type": "image/webp",
      "content-disposition": `inline; filename="foto-${photo.id}.webp"`,
      "x-content-type-options": "nosniff",
    });
    const served = await sharp(response.body).metadata();
    expect(served).toMatchObject({ format: "webp", width: 40, height: 60 });
    expect(served.exif).toBeUndefined();
    expect(JSON.stringify(await prisma.serviceOrderPhoto.findMany())).not.toContain("Marina");
  });

  it("diminui a foto grande e nunca aumenta a pequena", async () => {
    const big = await sharp({
      create: { width: 3000, height: 1500, channels: 3, background: "#26358c" },
    })
      .png()
      .toBuffer();
    await upload(attendant, [big, jpeg]);
    expect(await photosOf(attendant)).toMatchObject([
      { width: 1600, height: 800 },
      { width: 40, height: 60 },
    ]);
  });

  // O SVG e o GIF são válidos: o Sharp abriria os dois. Quem barra é a conferência do formato.
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script/></svg>';
  const gif = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  it.each([
    ["página HTML com nome de foto", Buffer.from("<html><script>alert(1)</script></html>")],
    ["SVG com script", Buffer.from(svg)],
    ["GIF", Buffer.from(gif, "base64")],
    ["início de JPEG seguido de lixo", Buffer.from("ffd8ffe000104a46494600", "hex")],
    ["arquivo vazio", Buffer.alloc(0)],
  ])("recusa %s, seja qual for o tipo informado", async (_name, data) => {
    const response = await upload(attendant, [jpeg, data]);
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("INVALID_PHOTO");
    // Nem a foto boa do mesmo envio fica para trás.
    expect(files.size).toBe(0);
    expect(await prisma.serviceOrderPhoto.count()).toBe(0);
  });

  it("código escondido depois da imagem não sobrevive", async () => {
    const payload = "<?php system('ls'); ?>";
    await upload(attendant, [Buffer.concat([jpeg, Buffer.from(payload)])]);
    expect(files.size).toBe(2);
    for (const data of files.values()) expect(data.includes(payload)).toBe(false);
  });

  it("limita o tamanho, a quantidade por envio e o total da ordem", async () => {
    const heavy = Buffer.concat([jpeg, Buffer.alloc(10 * 1024 * 1024)]);
    expect((await upload(attendant, [heavy])).body.error.message).toContain("até 10 MB");
    const seven = Array<Buffer>(7).fill(jpeg);
    expect((await upload(attendant, seven)).body.error.message).toContain("até 6 fotos");

    const uploadedById = attendant.id;
    await prisma.serviceOrderPhoto.createMany({
      data: Array.from({ length: 19 }, (_, index) => ({
        orderId,
        uploadedById,
        storageKey: `antiga-${index}`,
        category: "BEFORE" as const,
        width: 1,
        height: 1,
      })),
    });
    expect((await upload(attendant, [jpeg, jpeg])).body.error.code).toBe("TOO_MANY_PHOTOS");

    // Três envios ao mesmo tempo para uma vaga: um entra e os arquivos dos outros somem.
    files.clear();
    const responses = await Promise.all([1, 2, 3].map(() => upload(attendant, [jpeg])));
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
    expect(files.size).toBe(2);
  });

  it("exige a categoria e pelo menos uma foto", async () => {
    expect((await upload(attendant, [jpeg], "HOJE")).body.error.fields).toHaveProperty("category");
    expect((await upload(attendant, [])).body.error.code).toBe("INVALID_PHOTO");
  });

  it("ordem encerrada não recebe foto", async () => {
    const { id } = await createOrder({ status: "DELIVERED" });
    expect((await upload(attendant, [jpeg], "AFTER", id)).status).toBe(409);
    expect(files.size).toBe(0);
  });
});

describe("quem vê e quem apaga", () => {
  it("o cliente só alcança as fotos liberadas, e só enquanto o link vale", async () => {
    await upload(mechanic, [jpeg, jpeg]);
    const [first, second] = await photosOf(attendant);
    const change = { category: "DURING", visibleToCustomer: true };
    expect((await attendant.put(`/orders/${orderId}/photos/${first.id}`, change)).status).toBe(204);

    const { token } = (await attendant.post(`/orders/${orderId}/link`, { days: 5 })).body;
    const url = `/api/public/orders/${token}`;
    expect((await app.get(url)).body.photos).toEqual([
      { id: first.id, category: "DURING", width: 40, height: 60 },
    ]);
    expect((await app.get(`${url}/photos/${first.id}/thumb`)).status).toBe(200);
    expect((await app.get(`${url}/photos/${second.id}/thumb`)).status).toBe(404);
    expect((await app.get(`${url}/photos/${first.id}/original`)).status).toBe(404);

    await attendant.delete(`/orders/${orderId}/link`);
    expect((await app.get(`${url}/photos/${first.id}/thumb`)).status).toBe(410);
  });

  it("o link de uma ordem não abre a foto de outra", async () => {
    const other = await createOrder({ status: "IN_PROGRESS" });
    await upload(attendant, [jpeg], "BEFORE", other.id);
    const photo = await prisma.serviceOrderPhoto.findFirstOrThrow();
    await prisma.serviceOrderPhoto.updateMany({ data: { visibleToCustomer: true } });
    const { token } = (await attendant.post(`/orders/${orderId}/link`, { days: 5 })).body;
    const response = await app.get(`/api/public/orders/${token}/photos/${photo.id}/full`);
    expect(response.status).toBe(404);
  });

  it("o mecânico não vê foto de ordem alheia nem libera foto para o cliente", async () => {
    const other = await createOrder({ status: "IN_PROGRESS" });
    await upload(attendant, [jpeg], "BEFORE", other.id);
    const photo = await prisma.serviceOrderPhoto.findFirstOrThrow();
    const response = await mechanic.get(`/orders/${other.id}/photos/${photo.id}/full`);
    expect(response.status).toBe(404);

    await upload(mechanic, [jpeg]);
    const [mine] = await photosOf(mechanic);
    expect(mine.visibleToCustomer).toBe(false);
    const change = { category: "BEFORE", visibleToCustomer: true };
    expect((await mechanic.put(`/orders/${orderId}/photos/${mine.id}`, change)).status).toBe(403);
  });

  it("o mecânico apaga só as que enviou, e o arquivo vai junto", async () => {
    await upload(attendant, [jpeg]);
    await upload(mechanic, [jpeg]);
    const photos = await photosOf(mechanic);
    expect(photos.map(({ canDelete }: { canDelete: boolean }) => canDelete)).toEqual([false, true]);

    const remove = (person: Person, id: number) => person.delete(`/orders/${orderId}/photos/${id}`);
    expect((await remove(mechanic, photos[0].id)).status).toBe(403);
    expect(files.size).toBe(4);
    expect((await remove(mechanic, photos[1].id)).status).toBe(204);
    expect((await remove(attendant, photos[0].id)).status).toBe(204);
    expect(files.size).toBe(0);
  });
});

it("a pasta local guarda, lê e apaga", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "ordemcerta-"));
  try {
    const storage = folderStorage(path.join(directory, "fotos"));
    await storage.save("a.webp", Buffer.from("foto"));
    expect((await storage.read("a.webp")).toString()).toBe("foto");
    await storage.remove("a.webp");
    await storage.remove("a.webp");
    expect(await readdir(path.join(directory, "fotos"))).toEqual([]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
