import { lineNet, usd, type Catalog } from "../lib/model";
import { categoryName, productName } from "../lib/productText";
import replyColumns from "../../../shared/quote-reply-columns.json" with { type: "json" };
import { inSource, type DemoQuote, type Inquiry, type SourceLang } from "./model";

export function quoteBreakdown(quote: DemoQuote, lang: SourceLang, catalog: Catalog) {
  const lines = quote.rows.map(row => {
    const product = catalog[row.product];
    const netUnit = lineNet(row.unit, 1, quote.discount);
    const material = product?.roomMaterial, index = ["en","zh-CN","zh-TW","es"].indexOf(lang);
    const name = material && (!row.name || row.name===product.name) ? material.names[index] : row.name || product?.name || "";
    const description = material && (!row.description || row.description===product.detail) ? material.finishes[index] : row.description ?? product?.detail ?? "";
    return {...row, name, description,
      modelId:row.modelId || product?.sku || row.product, category:row.category ?? product?.category ?? "",
      gross:row.unit * row.qty, netUnit, net:netUnit * row.qty};
  });
  const groups = new Map<string, typeof lines>();
  let subtotal = 0;
  for (const row of lines) {
    subtotal += row.gross;
    const group = groups.get(row.category);
    if (group) group.push(row);
    else groups.set(row.category, [row]);
  }
  const categories = Array.from(groups, ([key, rows]) => ({
    key, rows, amount:rows.reduce((sum, r) => sum + r.net, 0),
    label:key ? categoryName(key, lang) : inSource(lang, "Other items", "其他商品", "其他商品", "Otros artículos"),
  }));
  return {lines, categories, subtotal};
}

type Breakdown = ReturnType<typeof quoteBreakdown>;

function itemDetails({categories}: Breakdown, discount: number, lang: SourceLang) {
  const sections: string[] = [];
  if (discount > 0) {
    sections.push(inSource(lang,
      `Unit prices and category totals include your ${discount}% discount.`,
      `以下单价和品类小计均已扣除 ${discount}% 的折扣。`,
      `以下單價和品類小計均已扣除 ${discount}% 的折扣。`,
      `Los precios unitarios y los totales por categoría incluyen el descuento del ${discount}%.`));
  }
  for (const {label, amount, rows} of categories) {
    const items = rows.map(row => {
      const name = productName(row, lang) || inSource(lang, "Quoted item", "报价商品", "報價商品", "Artículo cotizado");
      const parts = [`• ${name}`];
      const spec = row.description.trim();
      if (spec && spec !== name) parts.push(...spec.split(/\r?\n/).map(line => `  ${line}`));
      parts.push(`  ${row.qty} × ${usd(row.netUnit)} = ${usd(row.net)}`);
      return parts.join("\n");
    });
    sections.push([`${label} — ${usd(amount)}`, items.join("\n\n")].join("\n"));
  }
  return sections.join("\n\n");
}

function upgradeSavedReply(body: string, breakdown: Breakdown, lang: SourceLang, details: string) {
  const newline = body.includes("\r\n") ? "\r\n" : "\n";
  const saved = body.split(/\r?\n/);
  const productHeader = replyColumns[lang].join(" | ");
  const modelHeader = inSource(lang, "Model | Qty | Unit price | Line subtotal | After discount", "型号 | 数量 | 单价 | 折前小计 | 折后小计", "型號 | 數量 | 單價 | 折前小計 | 折後小計", "Modelo | Cant. | Precio unitario | Subtotal | Neto");
  const start = saved.findIndex(line => line === productHeader || line === modelHeader);
  if (start < 0) return body;

  // Replace only generated text that still matches the quotation. Keep any salesperson edits.
  const {lines, categories} = breakdown;
  const oldRows = lines.flatMap((row, i) => {
    // Some early drafts printed the internal variant ID instead of its shared catalog SKU.
    const oldModel = saved[start+1+i]?.startsWith(row.product+" | ") ? row.product : row.modelId;
    const cells = saved[start] === modelHeader
      ? [oldModel, row.qty, usd(row.unit), usd(row.gross), usd(row.net)]
      : [productName(row, lang) || "—", row.description || "—", row.qty, usd(row.net)];
    return cells.join(" | ").split(/\r?\n/);
  });
  const end = start + 1 + oldRows.length;
  if (!oldRows.every((row, i) => row === saved[start+1+i]) || saved[end]?.includes(" | ")) return body;

  const categoryHeading = inSource(lang, "Category totals after discount", "各品类折后合计", "各品類折後合計", "Totales por categoría con descuento");
  const categoryStart = saved.indexOf(categoryHeading, end);
  if (categoryStart >= 0) {
    if (!categories.every(({label,amount}, i) => saved[categoryStart+1+i] === `${label}: ${usd(amount)}`)) return body;
    const gap = saved[categoryStart-1] === "" ? 1 : 0;
    saved.splice(categoryStart-gap, gap+1+categories.length);
  }
  saved.splice(start, 1+oldRows.length, ...details.split("\n"));
  return saved.join(newline);
}

export function quoteReply(inquiry: Inquiry, quote: DemoQuote, lang: SourceLang, catalog: Catalog, savedBody?: string) {
  if (savedBody !== undefined && !savedBody.includes(" | ")) return savedBody;
  const breakdown = quoteBreakdown(quote, lang, catalog);
  const {discount, total} = quote;
  const details = itemDetails(breakdown, discount, lang);
  if (savedBody !== undefined) return upgradeSavedReply(savedBody, breakdown, lang, details);
  const {project, owner} = inquiry;
  const {subtotal} = breakdown;
  return [
    "Dear Customer,",
    "",
    inSource(lang, `Our quotation for ${project} is attached.`, `请查收 ${project} 的报价单。`, `請查收 ${project} 的報價單。`, `Adjuntamos la cotización para ${project}.`),
    "",
    details,
    "",
    inSource(lang, "Subtotal before discount", "折前商品合计", "折前商品合計", "Subtotal antes del descuento") + ": " + usd(subtotal),
    inSource(lang, "Discount", "折扣", "折扣", "Descuento") + ` (${discount}%): ${usd(total - subtotal)}`,
    inSource(lang, "Quotation total (USD)", "报价总计（美元）", "報價總計（美元）", "Total cotizado (USD)") + ": " + usd(total),
    inSource(lang, "Freight is quoted separately.", "运费另计。", "運費另計。", "El flete se cotiza por separado."),
    "",
    owner,
  ].join("\n");
}
