import { lineNet, usd, type Catalog } from "../lib/model";
import { categoryName } from "../lib/productText";
import { inSource, type DemoQuote, type Inquiry, type SourceLang } from "./model";

export function quoteBreakdown(quote: DemoQuote, lang: SourceLang, catalog: Catalog) {
  let subtotal = 0;
  const categoryTotals = new Map<string, number>();
  const lines = quote.rows.map(row => {
    const gross = row.unit * row.qty;
    const net = lineNet(row.unit, row.qty, quote.discount);
    const category = row.category ?? catalog[row.product]?.category ?? "";
    subtotal += gross;
    categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + net);
    return {...row, modelId:row.modelId || catalog[row.product]?.sku || row.product, gross, net};
  });
  const categories = Array.from(categoryTotals, ([category, amount]) => {
    const label = category ? categoryName(category, lang) : inSource(lang, "Other items", "其他商品", "其他商品", "Otros artículos");
    return {key:category, label, amount};
  });
  return {lines, categories, subtotal};
}

export function quoteReply(inquiry: Inquiry, quote: DemoQuote, lang: SourceLang, catalog: Catalog) {
  const { project, owner } = inquiry;
  const { discount, total } = quote;
  const {lines, categories, subtotal} = quoteBreakdown(quote, lang, catalog);
  return [
    "Dear Customer,",
    "",
    inSource(lang, `Our quotation for ${project} is attached.`, `请查收 ${project} 的报价单。`, `請查收 ${project} 的報價單。`, `Adjuntamos la cotización para ${project}.`),
    "",
    inSource(lang, "Model | Qty | Unit price | Line subtotal | After discount", "型号 | 数量 | 单价 | 折前小计 | 折后小计", "型號 | 數量 | 單價 | 折前小計 | 折後小計", "Modelo | Cant. | Precio unitario | Subtotal | Neto"),
    ...lines.map(row => [row.modelId, row.qty, usd(row.unit), usd(row.gross), usd(row.net)].join(" | ")),
    "",
    inSource(lang, "Category totals after discount", "各品类折后合计", "各品類折後合計", "Totales por categoría con descuento"),
    ...categories.map(({label,amount}) => `${label}: ${usd(amount)}`),
    "",
    inSource(lang, "Subtotal before discount", "折前商品合计", "折前商品合計", "Subtotal antes del descuento") + ": " + usd(subtotal),
    inSource(lang, "Discount", "折扣", "折扣", "Descuento") + ` (${discount}%): ${usd(total - subtotal)}`,
    inSource(lang, "Quotation total (USD)", "报价总计（美元）", "報價總計（美元）", "Total cotizado (USD)") + ": " + usd(total),
    inSource(lang, "Freight is quoted separately.", "运费另计。", "運費另計。", "El flete se cotiza por separado."),
    "",
    owner,
  ].join("\n");
}
