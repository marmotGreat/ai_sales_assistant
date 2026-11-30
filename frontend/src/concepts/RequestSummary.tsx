import { useMemo } from "react";
import { ArrowUpLeft, ChevronRight, ClipboardList, FileSpreadsheet, List, Mail, Plus, X } from "lucide-react";
import { usd, type Product } from "../lib/model";
import { productName } from "../lib/productText";
import { useDesk } from "./context";
import { quoteProjectId, useText, type OrderLine } from "./model";
import { CartQuantity } from "./OrderParts";
import styles from "./PurchaseRequest.module.css";

const sourceIcons = { email: Mail, list: List, file: FileSpreadsheet };
export type RequestSource = {
  key: string;
  kind: keyof typeof sourceIcons;
  title: string;
  detail: string;
  open: () => void;
};

type SummaryProps = {
  projectId?: string;
  sources: RequestSource[];
  cart: OrderLine[];
  busy: boolean;
  samplePreview: string;
  onSample: () => void;
  onAdd: (id: string) => void;
  onQuantity: (key: string, quantity: number) => void;
  onRemove: (key: string) => void;
};

export default function RequestSummary({projectId, sources, cart, busy, samplePreview, onSample, onAdd, onQuantity, onRemove}: SummaryProps) {
  const {catalog, data, workspace, locale} = useDesk();
  const t = useText();
  const recent = useMemo(() => {
    if (!projectId) return [];
    const quotes = data.quotes.filter(quote => quoteProjectId(quote, workspace.assignments) === projectId)
      .sort((a, b) => (b.generatedAt ?? b.created) - (a.generatedAt ?? a.created));
    const products = new Map<string, Product>();
    for (const quote of quotes) {
      for (const row of quote.rows) {
        const product = catalog[row.product];
        if (product) products.set(product.id, product);
        if (products.size === 3) return Array.from(products.values());
      }
    }
    return Array.from(products.values());
  }, [catalog, data.quotes, projectId, workspace.assignments]);
  const suggestions = recent.filter(p => !cart.some(row => row.product === p.id));
  const units = cart.reduce((total, row) => total + row.qty, 0);
  const subtotal = cart.every(row => catalog[row.product]?.priceCents != null)
    ? usd(cart.reduce((total, row) => total + catalog[row.product].priceCents * row.qty, 0)) : "—";
  const addLabel = t("Add", "添加", "新增", "Añadir");
  const removeLabel = t("Remove", "移除", "移除", "Quitar");

  return <aside className={`so-panel ${styles.summary}`} aria-labelledby="request-summary-heading">
    <header><h2 id="request-summary-heading"><ClipboardList size={20} aria-hidden="true"/>
      {t("Request summary", "本次需求", "本次需求", "Resumen de la solicitud")}</h2></header>
    {sources.length > 0 && <section className={styles.group}>
      <h3>{t("Sources to review", "待识别来源", "待辨識來源", "Fuentes por revisar")} <span>{sources.length}</span></h3>
      <ul className={styles.rows}>{sources.map(source => {
        const Icon = sourceIcons[source.kind];
        return <li key={source.key}><button type="button" className={styles.source} data-request-source={source.key}
          onClick={source.open} disabled={busy}>
          <Icon size={17} aria-hidden="true"/><span><strong>{source.title}</strong><small>{source.detail}</small></span>
          <ChevronRight size={15} aria-hidden="true"/>
        </button></li>;
      })}</ul>
    </section>}
    {cart.length > 0 && <section className={styles.group}>
      <h3>{t("Selected products", "已选商品", "已選商品", "Productos elegidos")} <span>{units} {units === 1 ? t("unit", "件", "件", "ud.") : t("units", "件", "件", "uds.")}</span></h3>
      <ul className={styles.rows}>{cart.map(row => {
        const p = catalog[row.product];
        return <li key={row.key} className={styles.product} data-request-product={row.product}>
          <div className={styles.productName}><strong>{p ? productName(p, locale) : row.product}</strong><small>{row.product}</small></div>
          <div className={styles.actions}>
            <CartQuantity value={row.qty} label={t("Quantity", "数量", "數量", "Cantidad") + " " + row.product}
              disabled={busy} onChange={quantity => onQuantity(row.key, quantity)}/>
            <button type="button" className={styles.remove} disabled={busy} onClick={() => onRemove(row.key)}
              aria-label={removeLabel + " " + row.product}><X size={15}/></button>
          </div>
        </li>;
      })}</ul>
      <div className={styles.subtotal}><span>{t("Selected catalog subtotal", "已选商品目录价小计", "已選商品目錄價小計", "Subtotal de catálogo de la selección")}</span>
        <strong data-request-subtotal>{subtotal}</strong></div>
    </section>}
    {!sources.length && suggestions.length > 0 && <section className={styles.group}>
      <h3>{t("Recently quoted in this project", "本项目近期报价商品", "本專案近期報價商品", "Productos cotizados en este proyecto")}</h3>
      <ul className={styles.rows}>{suggestions.map(p => <li key={p.id} className={styles.product}>
        <div className={styles.productName}><strong>{productName(p, locale)}</strong><small>{p.id}</small></div>
        <button type="button" className={styles.add} disabled={busy} data-add-recent={p.id} aria-label={addLabel + " " + p.id}
          onClick={() => onAdd(p.id)}><Plus size={16}/></button>
      </li>)}</ul>
    </section>}
    {!sources.length && !cart.length && !recent.length && <div className={styles.example}>
      <h3><Mail size={17} aria-hidden="true"/>{t("Sample email", "示例邮件", "範例郵件", "Correo de ejemplo")}</h3>
      <p>{samplePreview}</p>
      <button type="button" data-use-request-example disabled={busy} onClick={onSample}>
        <ArrowUpLeft size={16}/>{t("Use this example", "填入示例", "填入範例", "Usar este ejemplo")}
      </button>
    </div>}
  </aside>;
}
