import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import PDFDocument from "pdfkit";
import type { Quote, QuoteItem } from "./contracts";
import {
  formatDate,
  formatMileage,
  formatMoment,
  formatMoney,
  formatPhone,
  formatPlate,
  formatQuantity,
} from "./format";

const { resolve } = createRequire(import.meta.url);
// Em WOFF: o gerador de PDF não consegue embutir letras acentuadas de um WOFF2.
const font = (file: string) => readFileSync(resolve(`@fontsource/${file}-normal.woff`));
const FONTS = {
  regular: font("overpass/files/overpass-latin-400"),
  bold: font("overpass/files/overpass-latin-700"),
  heavy: font("overpass/files/overpass-latin-800"),
  mono: font("overpass-mono/files/overpass-mono-latin-600"),
};

/** Tinta azul e número em vermelho, como em um talão de ordem de serviço. */
const INK = "#26358c";
const RULE = "#a9b3dc";
const TEXT = "#1c2142";
const SOFT = "#545b80";
const NUMBER = "#c0262d";

const MARGIN = 42;
const LEFT = MARGIN;
const RIGHT = 595.28 - MARGIN;
const WIDTH = RIGHT - LEFT;
const BOTTOM = 841.89 - 64;
/** Os valores param antes da borda, para o título branco não encostar no fim da faixa. */
const VALUES_RIGHT = RIGHT - 9;

const COLUMNS = {
  quantity: { x: LEFT, width: 44, align: "right" },
  description: { x: LEFT + 58, width: 226, align: "left" },
  unit: { x: LEFT + 288, width: 72, align: "right" },
  discount: { x: LEFT + 364, width: 68, align: "right" },
  total: { x: LEFT + 436, width: VALUES_RIGHT - LEFT - 436, align: "right" },
} as const;
type Column = keyof typeof COLUMNS;

/** Monta o orçamento em A4. Devolve o documento, que também é o fluxo para enviar. */
export function renderQuote(quote: Quote): PDFKit.PDFDocument {
  const doc = new PDFDocument({
    size: "A4",
    margin: MARGIN,
    bufferPages: true,
    lang: "pt-BR",
    displayTitle: true,
    info: { Title: `Orçamento ${quote.number}`, Author: quote.shop.name },
  });
  for (const [name, data] of Object.entries(FONTS)) doc.registerFont(name, data);
  disableLigatures(doc);

  drawHeader(doc, quote);
  drawPeople(doc, quote);
  drawItems(doc, quote.items);
  drawTotals(doc, quote);
  drawFooters(doc);
  doc.end();
  return doc;
}

/**
 * O PDFKit grava as letras emendadas, como o "fi", de um jeito que os leitores entendem
 * pela metade: quem copiasse ou procurasse no PDF encontraria "ofcina".
 */
function disableLigatures(doc: PDFKit.PDFDocument) {
  type Write = (text: string, x?: number, y?: number, options?: object) => PDFKit.PDFDocument;
  const write = doc.text.bind(doc) as Write;
  doc.text = ((text, x, y, options) =>
    write(text, x, y, { ...options, features: { liga: false } })) as Write as typeof doc.text;
}

const style = (doc: PDFKit.PDFDocument, name: keyof typeof FONTS, size: number, color = TEXT) =>
  doc.font(name).fontSize(size).fillColor(color);

const rule = (doc: PDFKit.PDFDocument, y: number, color = RULE, width = 0.6) =>
  doc.moveTo(LEFT, y).lineTo(RIGHT, y).lineWidth(width).strokeColor(color).stroke();

function drawHeader(doc: PDFKit.PDFDocument, { shop, number, date, validUntil }: Quote) {
  const right = { width: 170, align: "right" } as const;
  style(doc, "heavy", 9, INK).text("Orçamento", RIGHT - 170, MARGIN, right);
  style(doc, "mono", 21, NUMBER).text(`Nº ${number}`, RIGHT - 170, MARGIN + 11, right);
  style(doc, "regular", 9, SOFT).text(`Emitido em ${formatDate(date)}`, RIGHT - 170, 84, right);
  if (validUntil) {
    style(doc, "bold", 9).text(`Válido até ${formatDate(validUntil)}`, RIGHT - 170, 97, right);
  }
  const rightEnd = doc.y;

  style(doc, "heavy", 19, INK).text(shop.name, LEFT, MARGIN, { width: 320, lineGap: -2 });
  style(doc, "regular", 9, SOFT).text(shop.address, LEFT, doc.y + 4, { width: 320 });
  if (shop.phone) doc.text(formatPhone(shop.phone));

  doc.y = Math.max(doc.y, rightEnd) + 12;
  rule(doc, doc.y, INK, 1.4);
}

function drawPeople(doc: PDFKit.PDFDocument, quote: Quote) {
  const { customer, vehicle } = quote;
  const top = doc.y + 12;
  const half = WIDTH / 2 - 10;
  const block = (x: number, label: string, title: string, details: string) => {
    style(doc, "bold", 8, INK).text(label, x, top, { width: half });
    style(doc, "bold", 11.5).text(title, x, doc.y + 1, { width: half });
    style(doc, "regular", 9, SOFT).text(details, x, doc.y + 1, { width: half });
    return doc.y;
  };
  const customerEnd = block(LEFT, "Cliente", customer.name, formatPhone(customer.phone));
  const vehicleEnd = block(
    LEFT + WIDTH / 2 + 10,
    "Veículo",
    `${formatPlate(vehicle.plate)}  ${vehicle.make} ${vehicle.model}`,
    `${vehicle.year}, ${vehicle.color.toLowerCase()}, ${formatMileage(quote.mileageKm)}`,
  );

  style(doc, "bold", 8, INK).text(
    "O que o cliente contou",
    LEFT,
    Math.max(customerEnd, vehicleEnd) + 10,
  );
  style(doc, "regular", 9.5).text(quote.complaint, LEFT, doc.y + 1, { width: WIDTH, lineGap: 1.5 });
  doc.y += 14;
}

function drawRow(
  doc: PDFKit.PDFDocument,
  y: number,
  cells: Partial<Record<Column, string>>,
  strong?: Column,
) {
  for (const [name, text] of Object.entries(cells) as [Column, string][]) {
    const { x, width, align } = COLUMNS[name];
    doc.font(name === strong ? "bold" : "regular").text(text, x, y, { width, align });
  }
}

function drawTableHead(doc: PDFKit.PDFDocument) {
  const y = doc.y;
  doc.rect(LEFT, y, WIDTH, 19).fill(INK);
  style(doc, "bold", 8.5, "#ffffff");
  for (const [name, text] of [
    ["quantity", "Qtd."],
    ["description", "Descrição"],
    ["unit", "Unitário"],
    ["discount", "Desconto"],
    ["total", "Total"],
  ] as const) {
    const { x, width, align } = COLUMNS[name];
    doc.text(text, x, y + 6, { width, align });
  }
  doc.y = y + 19;
}

/** Começa outra página quando o próximo trecho não cabe nesta. */
function ensureRoom(doc: PDFKit.PDFDocument, height: number, onNewPage?: () => void) {
  if (doc.y + height <= BOTTOM) return;
  doc.addPage();
  doc.y = MARGIN;
  onNewPage?.();
}

function drawItems(doc: PDFKit.PDFDocument, items: QuoteItem[]) {
  const head = () => drawTableHead(doc);
  ensureRoom(doc, 60);
  head();
  for (const [kind, title] of [
    ["PART", "Peças"],
    ["LABOR", "Mão de obra"],
  ] as const) {
    const group = items.filter((item) => item.kind === kind);
    if (group.length === 0) continue;

    ensureRoom(doc, 46, head);
    style(doc, "bold", 8.5, INK).text(title, COLUMNS.description.x, doc.y + 8);
    doc.y += 2;
    for (const item of group) {
      style(doc, "regular", 9.5);
      const { width } = COLUMNS.description;
      const height = doc.heightOfString(item.description, { width }) + 10;
      ensureRoom(doc, height, head);
      const y = doc.y;
      style(doc, "regular", 9.5);
      drawRow(
        doc,
        y + 5,
        {
          quantity: formatQuantity(item.quantityHundredths),
          description: item.description,
          unit: formatMoney(item.unitPriceCents),
          discount: item.discountCents ? `- ${formatMoney(item.discountCents)}` : "",
          total: formatMoney(item.totalCents),
        },
        "total",
      );
      doc.y = y + height;
      rule(doc, doc.y);
    }
  }
}

function drawTotals(doc: PDFKit.PDFDocument, { totals, decision }: Quote) {
  ensureRoom(doc, 130);
  const x = LEFT + 270;
  const width = VALUES_RIGHT - x;
  doc.y += 12;
  const line = (label: string, cents: number) => {
    const y = doc.y;
    style(doc, "regular", 9.5, SOFT).text(label, x, y);
    style(doc, "regular", 9.5).text(formatMoney(cents), x, y, { width, align: "right" });
    doc.y = y + 16;
  };
  line("Peças", totals.partsCents);
  line("Mão de obra", totals.laborCents);

  const y = doc.y + 2;
  doc.moveTo(x, y).lineTo(RIGHT, y).lineWidth(1.4).strokeColor(INK).stroke();
  style(doc, "heavy", 12, INK).text("Total", x, y + 12);
  style(doc, "heavy", 17).text(formatMoney(totals.totalCents), x, y + 8, { width, align: "right" });
  doc.y = y + 32;
  if (totals.discountCents > 0) {
    style(doc, "regular", 8.5, SOFT).text(
      `Já com ${formatMoney(totals.discountCents)} de desconto.`,
      x,
      doc.y,
      { width, align: "right" },
    );
  }

  const answer = decision
    ? `${decision.kind === "APPROVED" ? "Aprovado" : "Recusado"} por ${decision.name} em ${formatMoment(decision.at)}, pelo link.`
    : "Para aprovar, use o link que a oficina enviou para você.";
  style(doc, "bold", 10).text(answer, LEFT, doc.y + 16, { width: WIDTH });
}

function drawFooters(doc: PDFKit.PDFDocument) {
  const { count } = doc.bufferedPageRange();
  for (let page = 0; page < count; page++) {
    doc.switchToPage(page);
    // Abaixo da margem, o PDFKit abriria outra página para o rodapé.
    doc.page.margins.bottom = 0;
    rule(doc, 800);
    style(doc, "regular", 8, SOFT).text("Este orçamento não é nota fiscal.", LEFT, 806);
    doc.text(`Página ${page + 1} de ${count}`, LEFT, 806, { width: WIDTH, align: "right" });
  }
}
