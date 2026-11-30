import { lineNet, usd, type Catalog } from "../lib/model";
import { categoryName } from "../lib/productText";
import { inSource, type DemoQuote, type Inquiry, type SourceLang } from "./model";

export function quoteReply(inquiry: Inquiry, quote: DemoQuote, lang: SourceLang, catalog: Catalog) {
  const { project, owner } = inquiry;
  const { discount, total } = quote;
  let subtotal = 0;
  const categoryTotals = new Map<string, number>();
  const lines = quote.rows.map(({ product, qty, unit }) => {
    const gross = unit * qty;
    const net = lineNet(unit, qty, discount);
    const category = catalog[product]?.category || "";
    subtotal += gross;
    categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + net);
    return [product, qty, usd(unit), usd(gross), usd(net)].join(" | ");
  });
  const categories = Array.from(categoryTotals, ([category, amount]) => {
    const label = category ? categoryName(category, lang) : inSource(lang, "Other items", "其他商品", "其他商品", "Otros artículos");
    return `${label}: ${usd(amount)}`;
  });

  return [
    "Dear Customer,",
    "",
    inSource(lang, `Our quotation for ${project} is attached.`, `请查收 ${project} 的报价单。`, `請查收 ${project} 的報價單。`, `Adjuntamos la cotización para ${project}.`),
    "",
    inSource(lang, "Model | Qty | Unit price | Line subtotal | After discount", "型号 | 数量 | 单价 | 折前小计 | 折后小计", "型號 | 數量 | 單價 | 折前小計 | 折後小計", "Modelo | Cant. | Precio unitario | Subtotal | Neto"),
    ...lines,
    "",
    inSource(lang, "Category totals after discount", "各品类折后合计", "各品類折後合計", "Totales por categoría con descuento"),
    ...categories,
    "",
    inSource(lang, "Subtotal before discount", "折前商品合计", "折前商品合計", "Subtotal antes del descuento") + ": " + usd(subtotal),
    inSource(lang, "Discount", "折扣", "折扣", "Descuento") + ` (${discount}%): ${usd(total - subtotal)}`,
    inSource(lang, "Quotation total (USD)", "报价总计（美元）", "報價總計（美元）", "Total cotizado (USD)") + ": " + usd(total),
    inSource(lang, "Freight is quoted separately.", "运费另计。", "運費另計。", "El flete se cotiza por separado."),
    "",
    owner,
  ].join("\n");
}
