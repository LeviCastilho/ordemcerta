import type { Dashboard, OrderDetail } from "@ordemcerta/api/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { attendantOrder, mechanicOrder, ownerOrder, summary, vehicle } from "./fixtures";
import { attendant, failure, mechanic, mockApi, open, owner } from "./helpers";

const dashboard: Dashboard = {
  open: 4,
  awaitingApproval: 2,
  ready: 1,
  delivered: 3,
  revenueCents: 123_456,
};
const page = (items = [summary]) => ({ items, total: items.length, page: 1, pageSize: 20 });
const office = { "GET /mechanics": [{ id: 3, name: "Téo" }], "GET /orders": page() };

/** Abre a ordem 7 como a API a entregaria para este cargo. */
const openOrder = (order: OrderDetail, user = attendant, answers = {}) => {
  const calls = mockApi({ "GET /orders/7": order, ...answers });
  open("/painel/ordens/7", user);
  return calls;
};
const sent = (calls: ReturnType<typeof mockApi>) =>
  calls.filter(({ method }) => method !== "GET").map(({ method, path }) => `${method} ${path}`);

describe("acesso", () => {
  it("visitante entra e volta para a ordem que tinha pedido", async () => {
    mockApi({ "POST /auth/login": attendant, "GET /orders/7": attendantOrder });
    const router = open("/painel/ordens/7");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("E-mail"), "rui@teste.example");
    await user.type(screen.getByLabelText("Senha"), "uma senha{Enter}");
    await screen.findByRole("heading", { level: 1, name: /Nº 7/ });
    expect(router.state.location.pathname).toBe("/painel/ordens/7");
  });

  it("senha errada avisa e o e-mail digitado continua lá", async () => {
    mockApi({
      "POST /auth/login": () =>
        failure(401, { code: "LOGIN", message: "E-mail ou senha não conferem." }),
    });
    open("/entrar");
    const user = userEvent.setup();
    const email = await screen.findByLabelText<HTMLInputElement>("E-mail");
    await user.type(email, "rui@teste.example");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    await screen.findByText("E-mail ou senha não conferem.");
    expect(email.value).toBe("rui@teste.example");
    // Sem contas de demonstração no banco, nada na tela fala em demonstração.
    expect(screen.queryByText(/demonstração/i)).toBeNull();
  });

  it("na demonstração, um clique entra na conta do cargo escolhido", async () => {
    const account = { role: "ATTENDANT", email: "atendente@demo.example", password: "publica" };
    const calls = mockApi({
      "GET /auth/demo-accounts": [
        { ...account, role: "OWNER", email: "dono@demo.example" },
        account,
      ],
      "POST /auth/login": attendant,
      "GET /orders/7": attendantOrder,
    });
    const router = open("/painel/ordens/7");
    await screen.findByRole("button", { name: /^Entrar como dono/ });
    await userEvent.click(screen.getByRole("button", { name: /^Entrar como atendente/ }));
    await screen.findByRole("heading", { level: 1, name: /Nº 7/ });
    expect(router.state.location.pathname).toBe("/painel/ordens/7");
    expect(calls.find(({ method }) => method === "POST")?.body).toEqual({
      email: account.email,
      password: account.password,
    });
  });

  it.each([
    ["mecânico", mechanic, "/painel/clientes"],
    ["mecânico", mechanic, "/painel/ordens/nova"],
    ["mecânico", mechanic, "/painel/ordens/7/imprimir"],
    ["atendente", attendant, "/painel/equipe"],
    ["atendente", attendant, "/painel/oficina"],
  ])("%s não abre a tela que não é dele e nada é pedido à API", async (_role, user, path) => {
    const calls = mockApi({});
    open(path, user);
    await screen.findByRole("heading", { name: /não existe|não encontrada/i });
    expect(calls).toEqual([]);
  });

  it("uma conferência de sessão que falha não derruba a tela em uso", async () => {
    const calls = openOrder(attendantOrder, attendant, {
      "PUT /orders/7/diagnosis": null,
      "GET /auth/me": () => failure(500, { code: "ERROR", message: "Algo deu errado." }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /^Preencher/ }));
    await user.type(screen.getByLabelText("Diagnóstico"), "Pastilha no fim");
    await user.click(screen.getByRole("button", { name: "Salvar diagnóstico" }));
    await screen.findByText("Diagnóstico salvo");
    expect(calls.some(({ path }) => path === "/auth/me")).toBe(true);
    expect(screen.getByText("Barulho ao frear")).toBeDefined();
  });

  it("sair apaga o que a pessoa viu e volta para a entrada", async () => {
    mockApi({
      "GET /orders/7": mechanicOrder,
      "POST /auth/logout": {},
      "GET /auth/me": () => failure(401, { code: "LOGIN", message: "Entre de novo." }),
    });
    const router = open("/painel/ordens/7", mechanic);
    const user = userEvent.setup();
    await screen.findByText("Barulho ao frear");
    await user.click(screen.getAllByRole("button", { name: "Sair" })[0]!);
    await screen.findByLabelText("Senha");
    expect(router.state.location.pathname).toBe("/entrar");
  });
});

describe("lista de ordens", () => {
  it("o dono vê os indicadores e o total de cada ordem", async () => {
    mockApi({ ...office, "GET /dashboard": dashboard });
    open("/painel", owner);
    const indicators = await screen.findByRole("list", { name: "Indicadores" });
    expect(indicators.textContent).toMatch(/R\$\s1\.234,56/);
    expect(indicators.textContent).toContain("3 ordens entregues");
    expect((await screen.findByRole("link", { name: /Nº 7/ })).textContent).toMatch(/R\$\s310,00/);
  });

  it("o mecânico não vê valor, busca de cliente nem menu do balcão", async () => {
    const { totalCents: _, ...withoutTotal } = summary;
    const calls = mockApi({ "GET /orders": page([withoutTotal]) });
    open("/painel", mechanic);
    await screen.findByRole("heading", { name: "Minhas ordens" });
    await screen.findByRole("link", { name: /Nº 7/ });

    expect(document.body.textContent).not.toMatch(/R\$|Total/);
    const menu = screen.getByRole("navigation", { name: "Principal" });
    expect(
      within(menu)
        .getAllByRole("link")
        .map(({ textContent }) => textContent),
    ).toEqual(["Ordens", "Minha conta"]);
    expect(screen.queryByLabelText(/Busca rápida/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Abrir ordem" })).toBeNull();
    expect(calls.every(({ path }) => path.startsWith("/orders?"))).toBe(true);
  });

  it("os filtros vão para a consulta e para o endereço, e voltam para a primeira página", async () => {
    const calls = mockApi(office);
    const router = open("/painel/ordens?pagina=2", attendant);
    const user = userEvent.setup();
    await screen.findByRole("option", { name: "Téo" });
    await user.selectOptions(screen.getByLabelText("Status"), "Pronta");
    await user.selectOptions(screen.getByLabelText("Mecânico"), "Téo");
    expect(router.state.location.search).toBe("?status=READY&mecanico=3");
    await waitFor(() =>
      expect(calls.at(-1)!.path).toBe("/orders?q=&page=1&status=READY&mechanicId=3"),
    );
  });

  it("filtro sem resultado oferece limpar, em vez de dizer que não há ordens", async () => {
    mockApi({
      ...office,
      "GET /orders": ({ path }: { path: string }) =>
        page(path.includes("status=CANCELED") ? [] : [summary]),
    });
    open("/painel/ordens?status=CANCELED", attendant);
    const user = userEvent.setup();
    await screen.findByText("Nenhuma ordem com esses filtros");
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await screen.findByRole("link", { name: /Nº 7/ });
  });
});

describe("cada cargo na ordem", () => {
  it("o dono vê custo e margem", async () => {
    openOrder(ownerOrder, owner);
    expect(await screen.findByText("Margem")).toBeDefined();
    expect(document.body.textContent).toMatch(/R\$\s114,00/);
  });

  it("o atendente monta o orçamento sem custo na tela nem no envio", async () => {
    const calls = openOrder(attendantOrder, attendant, { "POST /orders/7/items": { id: 32 } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Incluir item" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByLabelText(/custo/i)).toBeNull();
    expect(screen.queryByRole("columnheader", { name: /custo/i })).toBeNull();
    expect(screen.queryByText("Margem")).toBeNull();

    await user.click(within(dialog).getByLabelText("Mão de obra"));
    await user.type(within(dialog).getByLabelText("Descrição"), "Troca dos discos");
    await user.clear(within(dialog).getByLabelText("Quantidade"));
    await user.type(within(dialog).getByLabelText("Quantidade"), "1,5");
    await user.type(within(dialog).getByLabelText("Valor unitário"), "1.120,50{Enter}");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.find(({ method }) => method === "POST")!.body).toEqual({
      kind: "LABOR",
      description: "Troca dos discos",
      quantityHundredths: 150,
      unitPriceCents: 112_050,
      discountCents: 0,
    });
  });

  it("o mecânico vê o serviço, sem valores, contato do cliente nem link", async () => {
    openOrder(mechanicOrder, mechanic);
    await screen.findByText("Disco de freio");
    expect(document.body.textContent).not.toMatch(/R\$|91234/);
    expect(screen.queryByRole("link", { name: "Bia Teste" })).toBeNull();
    for (const name of ["Link do cliente", "Imprimir", "PDF"]) {
      expect(screen.queryByText(name)).toBeNull();
    }
    expect(screen.getByRole("button", { name: "Serviço pronto" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Enviar fotos" })).toBeDefined();
  });
});

describe("itens", () => {
  it("se a API recusar, o que foi digitado continua e o foco vai para o campo errado", async () => {
    openOrder(attendantOrder, attendant, {
      "POST /orders/7/items": () =>
        failure(422, {
          code: "INVALID",
          message: "Confira os campos.",
          fields: { unitPriceCents: "Informe um número." },
        }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Incluir item" }));
    const description = screen.getByLabelText<HTMLInputElement>("Descrição");
    await user.type(description, "Pastilha");
    await user.type(screen.getByLabelText("Valor unitário"), "dez reais");
    await user.click(screen.getByRole("button", { name: "Salvar item" }));

    await screen.findByText("Informe um número.");
    const price = screen.getByLabelText<HTMLInputElement>("Valor unitário");
    expect(description.value).toBe("Pastilha");
    expect(price.value).toBe("dez reais");
    expect(document.activeElement).toBe(price);
  });

  it("excluir pede confirmação", async () => {
    const calls = openOrder(attendantOrder, attendant, { "DELETE /orders/7/items/31": null });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Excluir Disco de freio" }));
    await user.click(screen.getByRole("button", { name: "Voltar" }));
    expect(sent(calls)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Excluir Disco de freio" }));
    await user.click(screen.getByRole("button", { name: "Excluir item" }));
    await waitFor(() => expect(sent(calls)).toEqual(["DELETE /orders/7/items/31"]));
  });

  it("depois de aprovado os itens travam, e o dono só completa o custo", async () => {
    const approved: OrderDetail = {
      ...ownerOrder,
      status: "APPROVED",
      allowed: { statuses: ["IN_PROGRESS"], items: false, changes: true },
    };
    const calls = openOrder(approved, owner, { "PUT /orders/7/items/31": null });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Informar custo de Disco de freio" }),
    );
    expect(screen.queryByRole("button", { name: "Incluir item" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Excluir/ })).toBeNull();
    expect(screen.queryByLabelText("Valor unitário")).toBeNull();

    const cost = screen.getByLabelText("Custo interno por unidade");
    await user.clear(cost);
    await user.type(cost, "100{Enter}");
    await waitFor(() => expect(sent(calls)).toEqual(["PUT /orders/7/items/31"]));
    // O que o cliente aprovou vai igual: a API recusaria qualquer diferença.
    expect(calls.find(({ method }) => method === "PUT")!.body).toEqual({
      kind: "PART",
      description: "Disco de freio",
      quantityHundredths: 200,
      unitPriceCents: 16_490,
      discountCents: 1_980,
      unitCostCents: 10_000,
    });
  });
});

describe("status e link", () => {
  it("cancelar a ordem só depois de confirmar", async () => {
    const calls = openOrder(attendantOrder, attendant, { "PUT /orders/7/status": null });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Cancelar ordem" }));
    expect(sent(calls)).toEqual([]);
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar ordem" }));
    await waitFor(() => expect(sent(calls)).toEqual(["PUT /orders/7/status"]));
    expect(calls.find(({ method }) => method === "PUT")!.body).toEqual({ status: "CANCELED" });
  });

  it("só aparecem os botões que a API permite agora", async () => {
    openOrder({ ...attendantOrder, status: "DELIVERED", allowed: closed });
    await screen.findByText("Barulho ao frear");
    for (const name of [/Cancelar ordem/, /Incluir item/, /Enviar fotos/, /Editar/, /Preencher/]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it("orçamento sem item não vai para o cliente", async () => {
    openOrder({ ...attendantOrder, items: [] });
    const ask = await screen.findByRole<HTMLButtonElement>("button", { name: "Pedir aprovação" });
    expect(ask.disabled).toBe(true);
  });

  it("pedir aprovação leva a validade e a duração escolhidas e mostra o link", async () => {
    let attempts = 0;
    const calls = openOrder(attendantOrder, attendant, {
      "POST /orders/7/approval-request": () =>
        attempts++ === 0
          ? failure(500, { code: "ERROR", message: "Algo deu errado." })
          : { token: "segredo", expiresAt: "2099-06-01T12:00:00.000Z" },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Pedir aprovação" }));
    await user.selectOptions(screen.getByLabelText("Link funciona por"), "15 dias");
    const submit = screen.getByRole("button", { name: "Gerar link do cliente" });
    await user.click(submit);
    await screen.findByText("Algo deu errado.");
    await user.click(submit);
    const link = await screen.findByLabelText<HTMLInputElement>("Link do cliente");
    expect(link.value).toMatch(/\/os\/segredo$/);
    expect(sent(calls)).toEqual(Array(2).fill("POST /orders/7/approval-request"));
    expect(calls.findLast(({ method }) => method === "POST")!.body).toEqual({
      validUntil: "2099-05-11",
      days: 15,
    });
  });

  it("o link pronto vai com a mensagem do WhatsApp e dá para copiar", async () => {
    const waiting: OrderDetail = { ...attendantOrder, status: "AWAITING_APPROVAL" };
    openOrder(waiting, attendant, {
      "POST /orders/7/link": { token: "segredo", expiresAt: "2099-06-01T12:00:00.000Z" },
    });
    const user = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, "writeText");
    await user.click(await screen.findByRole("button", { name: "Gerar link" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Gerar link" }));

    const url = `${location.origin}/os/segredo`;
    expect((await screen.findByLabelText<HTMLInputElement>("Link do cliente")).value).toBe(url);
    const whatsapp = screen.getByRole<HTMLAnchorElement>("link", { name: "Enviar pelo WhatsApp" });
    expect(whatsapp.href).toContain("https://wa.me/5511912345678?text=");
    expect(decodeURIComponent(whatsapp.href)).toContain(url);
    await user.click(screen.getByRole("button", { name: "Copiar link" }));
    await screen.findByRole("button", { name: "Link copiado" });
    expect(copy).toHaveBeenCalledWith(url);
  });
});

const closed = { statuses: [], items: false, changes: false };

describe("fotos", () => {
  it("manda os arquivos escolhidos com o momento do serviço", async () => {
    const calls = openOrder(mechanicOrder, mechanic, { "POST /orders/7/photos": [] });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Enviar fotos" }));
    const dialog = screen.getByRole("dialog");
    const submit = within(dialog).getByRole<HTMLButtonElement>("button", { name: "Enviar" });
    expect(submit.disabled).toBe(true);

    const photo = new File(["x"], "disco.jpg", { type: "image/jpeg" });
    await user.upload(within(dialog).getByLabelText(/^Fotos/), photo);
    await user.selectOptions(within(dialog).getByLabelText("Momento"), "Depois do serviço");
    await user.click(submit);
    await waitFor(() => expect(sent(calls)).toEqual(["POST /orders/7/photos"]));
    // O jsdom não põe no FormData o arquivo escolhido pelo teste, então aqui só dá para ver o resto.
    const body = calls.find(({ method }) => method === "POST")!.body as FormData;
    expect(body.has("photos")).toBe(true);
    expect(body.get("category")).toBe("AFTER");
  });

  it("o balcão escolhe foto por foto o que o cliente vê", async () => {
    const photo = {
      id: 9,
      category: "BEFORE" as const,
      width: 800,
      height: 600,
      visibleToCustomer: false,
      canDelete: true,
    };
    const calls = openOrder({ ...attendantOrder, photos: [photo] }, attendant, {
      "PUT /orders/7/photos/9": null,
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Só a oficina/ }));
    await user.click(screen.getByLabelText("O cliente vê esta foto"));
    await waitFor(() => expect(sent(calls)).toEqual(["PUT /orders/7/photos/9"]));
    expect(calls.find(({ method }) => method === "PUT")!.body).toEqual({
      category: "BEFORE",
      visibleToCustomer: true,
    });
  });
});

describe("abrir ordem", () => {
  const customer = { id: 4, name: "Bia Teste", phone: "5511912345678" };
  const answers = {
    ...office,
    "GET /search": [{ vehicle, customer, openOrder: null }],
    "GET /vehicles/5": { vehicle, customer, openOrder: { id: 6, status: "READY" } },
    "GET /orders/7": attendantOrder,
  };

  it("acha o carro pela placa, avisa da ordem aberta e guarda o texto se der erro", async () => {
    let attempts = 0;
    const calls = mockApi({
      ...answers,
      "POST /orders": () =>
        attempts++ === 0
          ? failure(422, {
              code: "INVALID",
              message: "Confira os campos.",
              fields: { mileageKm: "Informe um número." },
            })
          : { id: 7 },
    });
    const router = open("/painel/ordens/nova", attendant);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("De quem é o carro?"), "tst");
    await user.click(await screen.findByRole("link", { name: /^Abrir ordem/ }));

    const complaint = await screen.findByLabelText<HTMLTextAreaElement>("O que o cliente contou");
    expect(screen.getByRole("link", { name: "ordem 6" })).toBeDefined();
    await user.type(complaint, "Luz do freio acesa");
    await user.click(screen.getByRole("button", { name: "Abrir ordem" }));
    await screen.findByText("Informe um número.");
    expect(complaint.value).toBe("Luz do freio acesa");

    await user.type(screen.getByLabelText("Quilometragem"), "87.500");
    await user.selectOptions(screen.getByLabelText("Mecânico"), "Téo");
    await user.click(screen.getByRole("button", { name: "Abrir ordem" }));
    await screen.findByRole("heading", { level: 1, name: /Nº 7/ });
    expect(router.state.location.pathname).toBe("/painel/ordens/7");
    expect(calls.findLast(({ method }) => method === "POST")!.body).toEqual({
      vehicleId: 5,
      mileageKm: 87_500,
      complaint: "Luz do freio acesa",
      diagnosis: "",
      mechanicId: 3,
    });
  });

  it("nada é buscado com uma letra só", async () => {
    const calls = mockApi(answers);
    open("/painel/ordens/nova", attendant);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("De quem é o carro?"), "t");
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(calls).toEqual([]);
  });
});
