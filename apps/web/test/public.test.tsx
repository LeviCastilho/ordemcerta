import type { PublicOrder } from "@ordemcerta/api/contracts";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { publicOrder } from "./fixtures";
import { failure, mockApi, open } from "./helpers";

const token = "abc";
const get = `GET /public/orders/${token}`;
const answer = `POST /public/orders/${token}/decision`;
const show = () => open(`/os/${token}`);

const nameField = () => screen.findByLabelText<HTMLInputElement>("Seu nome");
const approveButton = () => screen.getByRole("button", { name: /^Aprovar/ });

const approved: PublicOrder = {
  ...publicOrder,
  status: "APPROVED",
  canDecide: false,
  decision: { kind: "APPROVED", name: "Bia Teste", at: "2026-05-04T15:30:00.000Z" },
};

describe("página do cliente", () => {
  it("mostra itens e total, e aprova com o nome e a versão do orçamento que está na tela", async () => {
    const calls = mockApi({ [get]: publicOrder, [answer]: approved });
    const user = userEvent.setup();
    show();

    expect((await screen.findByRole("heading", { level: 1 })).textContent).toMatch(/R\$\s310,00/);
    expect(screen.getByText("Disco de freio")).toBeDefined();
    await user.type(await nameField(), "Bia Teste");
    await user.click(approveButton());

    const heading = await screen.findByRole("heading", { name: "Orçamento aprovado" });
    expect(calls.at(-1)!.body).toEqual({
      decision: "APPROVED",
      name: "Bia Teste",
      quoteVersion: 3,
    });
    // O carimbo traz nome, dia e hora, e o foco vai para a notícia.
    expect(screen.getByText("por Bia Teste")).toBeDefined();
    expect(screen.getByText("04/05/2026 às 12h30")).toBeDefined();
    expect(document.activeElement).toBe(heading);
    expect(screen.queryByLabelText("Seu nome")).toBeNull();
  });

  it("recusar também leva o nome", async () => {
    const refused: PublicOrder = {
      ...approved,
      status: "DRAFT",
      items: [],
      totals: null,
      decision: { ...approved.decision!, kind: "REFUSED" },
    };
    const calls = mockApi({ [get]: publicOrder, [answer]: refused });
    const user = userEvent.setup();
    show();
    await user.type(await nameField(), "Bia Teste");
    await user.click(screen.getByRole("button", { name: "Recusar" }));

    await screen.findByRole("heading", { name: "Você recusou o orçamento" });
    expect(calls.at(-1)!.body).toMatchObject({ decision: "REFUSED", name: "Bia Teste" });
    expect(screen.queryByText("Disco de freio")).toBeNull();
  });

  it("apertar Enter no nome não aprova nada", async () => {
    const calls = mockApi({ [get]: publicOrder });
    const user = userEvent.setup();
    show();
    await user.type(await nameField(), "Bia Teste{Enter}");
    expect(calls.map(({ method }) => method)).toEqual(["GET"]);
  });

  it("se a oficina mudou o orçamento, mostra o novo e o nome digitado continua lá", async () => {
    const changed: PublicOrder = {
      ...publicOrder,
      quoteVersion: 4,
      totals: { ...publicOrder.totals!, totalCents: 40_000 },
    };
    let reads = 0;
    const calls = mockApi({
      [get]: () => (reads++ === 0 ? publicOrder : changed),
      [answer]: () =>
        failure(409, { code: "QUOTE_CHANGED", message: "A oficina mudou o orçamento." }),
    });
    const user = userEvent.setup();
    show();
    await user.type(await nameField(), "Bia Teste");
    await user.click(approveButton());

    await screen.findByRole("button", { name: /^Aprovar R\$\s400,00$/ });
    expect(screen.getByRole("alert").textContent).toContain("A oficina mudou o orçamento.");
    expect((await nameField()).value).toBe("Bia Teste");

    await user.click(approveButton());
    const answers = calls.filter(({ method }) => method === "POST");
    expect(answers.map(({ body }) => body)).toMatchObject([
      { quoteVersion: 3 },
      { quoteVersion: 4 },
    ]);
  });

  it("sem nome, aponta o campo e leva o foco até ele", async () => {
    mockApi({
      [get]: publicOrder,
      [answer]: () =>
        failure(422, {
          code: "INVALID",
          message: "Confira os campos.",
          fields: { name: "Preencha o seu nome." },
        }),
    });
    const user = userEvent.setup();
    show();
    const field = await nameField();
    await user.click(approveButton());
    await screen.findByText("Preencha o seu nome.");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field);
  });

  it("com os preços vencidos, dá para recusar, mas não para aprovar", async () => {
    mockApi({ [get]: { ...publicOrder, validUntil: "2026-05-01", quoteExpired: true } });
    show();
    await screen.findByRole("heading", { name: "Os preços deste orçamento venceram" });
    expect(screen.queryByRole("button", { name: /Aprovar/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Recusar" })).toBeDefined();
  });

  it("link desativado explica o que houve e não oferece tentar de novo", async () => {
    mockApi({
      [get]: () => failure(410, { code: "LINK_REVOKED", message: "Este link foi desativado." }),
    });
    show();
    expect((await screen.findByRole("alert")).textContent).toContain("Este link foi desativado.");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("queda do servidor não vira link inválido: dá para tentar de novo", async () => {
    let reads = 0;
    mockApi({
      [get]: () =>
        reads++ === 0 ? failure(500, { code: "ERROR", message: "Algo deu errado." }) : publicOrder,
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await nameField()).toBeDefined();
  });

  it("só avisa que é demonstração quando é", async () => {
    mockApi({ [get]: publicOrder });
    show();
    await nameField();
    expect(screen.queryByText(/demonstração/i)).toBeNull();
  });
});
