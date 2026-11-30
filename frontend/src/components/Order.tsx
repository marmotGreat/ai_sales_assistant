import { useEffect, useRef, useState } from "react";
import {
  api,
  amounts,
  CartRow,
  Catalog,
  Draft,
  findProducts,
  mergeRows,
  Policy,
  QuoteSummary,
  SavedQuote,
  Stocks,
  usd,
} from "../lib/model";
import { ChoiceGroup, StockBadge } from "./Fields";
import inquiryExamples from "../../../shared/inquiry-emails.json";
import RecognitionTable from "./RecognitionTable";
import CatalogModelSelect from "./CatalogModelSelect";
import { catalogDescription, productName } from "../lib/productText";
import { demands } from "../concepts/sources";

const previewColumns = [
  { key: "model", label: "型号" }, { key: "productName", label: "商品名称" }, { key: "description", label: "商品描述" },
  { key: "qty", label: "数量" }, { key: "stock", label: "库存" },
  { key: "total", label: "目录价小计", note: "USD" },
];

type ParsedRequest = {
  lines: (CartRow & { sure: boolean; excluded?: boolean })[];
  choices: { text: string; qty: number; candidates: string[] }[];
  missed: string[];
  facts: Partial<Draft>;
};
type PreviewRow = {text:string; product:string; candidates:string[]; qty:number; sure:boolean; excluded?:boolean};
type Preview = {rows:PreviewRow[]; missed:string[]; facts:Partial<Draft>};

function orderPreview(source:string,catalog:Catalog,parsed:ParsedRequest):Preview {
  const items=demands([{kind:"text",name:"",lang:"zh-CN",text:source}],{},catalog);
  const rows:PreviewRow[]=[], coveredIds=new Set<string>(), coveredSources=new Set<string>(), missed=new Set(parsed.missed);
  for (const item of items) {
    coveredIds.add(item.key);
    for (const id of item.choices) coveredIds.add(id);
    for (const e of item.evidence) coveredSources.add(e.quote.trim());
    // Retain the account workflow's quantity limit and its rejected malformed input.
    if ((item.qty??1)>9999 || item.evidence.some(e=>missed.has(e.quote.trim()) &&
      (catalog[item.key] || /(?:^|[\s,x:=])(?:-\d|0(?=\s*(?:台|件|个|pcs|$)))|\d+\.\d+\s*(?:台|件|pcs|$)/i.test(e.quote)))) continue;
    if (!item.product) { for (const e of item.evidence) missed.add(e.quote.trim()); }
    else for (const e of item.evidence) missed.delete(e.quote.trim());
    const previous=parsed.lines.find(r=>r.product===item.product);
    rows.push({text:item.label,product:item.product,candidates:item.choices,qty:item.qty??previous?.qty??1,sure:item.qty!==null||!!previous?.sure});
  }
  for (const line of parsed.lines) if (!coveredIds.has(line.product))
    rows.push({...line,text:line.product,candidates:[line.product]});
  for (const line of parsed.choices) if (!coveredSources.has(line.text.trim()) && !line.candidates.some(id=>coveredIds.has(id)))
    rows.push({...line,product:line.candidates[0]??"",sure:true});
  return {rows,missed:[...missed],facts:parsed.facts};
}
const modes = [
  ["email", "粘贴询价邮件"],
  ["say", "描述需求"],
  ["search", "搜索与查库存"],
  ["list", "粘贴或导入清单"],
  ["reorder", "历史复购"],
] as const;
type Mode = (typeof modes)[number][0];
const examples = [
  "2 台 MET-WTH-2430；3 台 MET-UBS-118",
  "MET-WTH-2430, 4\nFLO-4106 x 2",
  "2 台重型工作台",
];
const emailSample = inquiryExamples.manual.bodies["zh-CN"].join("\n");
export function Totals({ d, c }: { d: Draft; c: Catalog }) {
  const t = amounts(d, c);
  return (
    <div className="cart-totals">
      <div>
        <span>目录小计</span>
        <b>{usd(t.gross)}</b>
      </div>
      <div>
        <span>
          商品净额 · 折扣 {d.discount}% <span className="data-tag">演示值</span>
        </span>
        <strong>{usd(t.net)}</strong>
      </div>
    </div>
  );
}
export function Discount({
  d,
  change,
  policy,
  columns,
}: {
  d: Draft;
  change: (d: Draft) => void;
  policy: Policy;
  columns?: 2 | 3;
}) {
  return (
    <ChoiceGroup
      label="报价折扣"
      tag="演示值"
      columns={columns}
      value={String(d.discount)}
      options={policy.discounts.map((v) => ({
        value: String(v),
        label: v === 0 ? "无折扣" : v + "% 折扣",
        note: v === 0 ? "使用目录单价" : "按目录价的 " + (100 - v) + "% 计价",
      }))}
      onChange={(v) => change({ ...d, discount: Number(v) })}
    />
  );
}
export default function Order({
  d,
  change,
  c,
  stocks,
  policy,
  history,
  notify,
}: {
  d: Draft;
  change: (d: Draft) => void;
  c: Catalog;
  stocks: Stocks;
  policy: Policy;
  history: QuoteSummary[];
  notify: (s: string) => void;
}) {
  const [mode, modeSet] = useState<Mode>("email");
  const [texts, textsSet] = useState({ email: "", say: "", list: "" });
  const [preview, previewSet] = useState<Preview | null>(null);
  const [search, searchSet] = useState("");
  const [counts, countsSet] = useState<Record<string, number>>({});
  const [last, lastSet] = useState<SavedQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);
  const products = Object.values(c);
  const found = search.trim() ? findProducts(products, search) : [];
  useEffect(() => {
    let active = true;
    if (mode === "reorder" && history[0]) {
      api<SavedQuote>("quotes/" + history[0].id)
        .then((x) => {
          if (active) lastSet(x);
        })
        .catch((e) => notify(e.message));
    }
    return () => {
      active = false;
    };
  }, [mode, history, notify]);
  function selectMode(key: Mode) {
    requestId.current++;
    modeSet(key);
    previewSet(null);
    setBusy(false);
  }
  async function read(source: string, key: "email" | "say" | "list") {
    const id = ++requestId.current;
    setBusy(true);
    try {
      const v = await api<ParsedRequest>("parse", "POST", {
        mode: key,
        text: source,
      });
      if (id === requestId.current) previewSet(orderPreview(source,c,v));
    } catch (e) {
      if (id === requestId.current) notify((e as Error).message);
    } finally {
      if (id === requestId.current) setBusy(false);
    }
  }
  const selectedRows = preview?.rows.filter(row=>row.product&&!row.excluded).map(({product,qty})=>({product,qty}))??[];
  function editRow(index:number,change:Partial<PreviewRow>){
    previewSet(prev=>prev&&({...prev,rows:prev.rows.map((row,i)=>i===index?{...row,...change}:row)}));
  }
  function commit() {
    if (!preview || !selectedRows.length) return;
    const v = { ...d, cart: mergeRows(d.cart, selectedRows) };
    if (mode === "email") {
      for (const k of ["project", "shipTo"] as const)
        if (preview.facts[k]) v[k] = String(preview.facts[k]);
      for (const k of ["company", "contact"] as const)
        if (!v[k] && preview.facts[k]) v[k] = String(preview.facts[k]);
      for (const k of ["limited", "liftgate"] as const)
        if (preview.facts[k]) v[k] = true;
    }
    change(v);
    previewSet(null);
    textsSet({ email: "", say: "", list: "" });
    notify("已加入购物车");
  }
  function setQty(key: string, n: number) {
    change({
      ...d,
      cart: d.cart
        .map((r) =>
          r.product === key
            ? { product: key, qty: Math.min(9999, Math.round(n) || 0) }
            : r,
        )
        .filter((r) => r.qty > 0),
    });
  }
  const inputMode =
    mode === "email" || mode === "say" || mode === "list" ? mode : null;
  return (
    <div className="columns order-grid">
      <section>
        <article className="panel">
          <div className="tabs" role="tablist">
            {modes.map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={mode === key}
                onClick={() => selectMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {inputMode && (
            <>
              <label className="field">
                {mode === "email"
                  ? "客户询价邮件"
                  : mode === "say"
                    ? "需要哪些设备？"
                    : "每行一个型号和数量"}
                <textarea
                  id={"entry-" + inputMode}
                  rows={mode === "email" ? 9 : mode === "say" ? 3 : 6}
                  className={mode === "list" ? "mono" : undefined}
                  maxLength={20000}
                  value={texts[inputMode]}
                  placeholder={
                    mode === "list"
                      ? "MET-WTH-2430, 2"
                      : mode === "say"
                        ? "例如：2 台 MET-WTH-2430"
                        : "您好，请报价两台 MET-WTH-2430 工作台和一台 MET-UBS-118 水池。收货地…"
                  }
                  onChange={(e) => {
                    textsSet({ ...texts, [inputMode]: e.target.value });
                    previewSet(null);
                  }}
                />
              </label>
              <div className="actions">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => read(texts[inputMode], inputMode)}
                >
                  {mode === "email"
                    ? "读取邮件"
                    : mode === "say"
                      ? "生成购物车预览"
                      : "解析清单"}
                </button>
                {mode === "email" && (
                  <button
                    className="ghost"
                    onClick={() => {
                      textsSet({ ...texts, email: emailSample });
                      read(emailSample, "email");
                    }}
                  >
                    试用示例邮件
                  </button>
                )}
                {mode === "email" && (
                  <a href="/mail-pilot.html?lang=zh-CN" target="_blank" rel="noopener noreferrer">
                    163 邮件抬头与正文试判
                  </a>
                )}
              </div>
              {mode === "say" && (
                <div className="chips examples">
                  {examples.map((x) => (
                    <button
                      key={x}
                      onClick={() => {
                        textsSet({ ...texts, say: x });
                        read(x, "say");
                      }}
                    >
                      {x}
                    </button>
                  ))}
                </div>
              )}
              {mode === "list" && (
                <label className="field upload">
                  从 TXT、CSV 或 TSV 导入
                  <input
                    type="file"
                    accept=".txt,.csv,.tsv"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (!/\.(txt|csv|tsv)$/i.test(file.name)) {
                        notify("请选择 TXT、CSV 或 TSV 文件。");
                        return;
                      }
                      try {
                        const all = await file.text();
                        const val = all.slice(0, 20000);
                        textsSet((t) => ({ ...t, list: val }));
                        if (all.length > val.length)
                          notify("已读取前 20,000 个字符");
                        await read(val, "list");
                      } catch {
                        notify("无法读取文件");
                      }
                    }}
                  />
                  <small>
                    浏览器读取文本，最多 20,000
                    个字符。仅向本地后端提交待解析的文本。
                  </small>
                </label>
              )}
            </>
          )}
          {preview && (
            <div className="preview">
              <h3>识别结果</h3>
              {Object.values(preview.facts).some(Boolean) && (
                <dl className="facts">
                  {[
                    [
                      "发件人",
                      [preview.facts.contact, preview.facts.company]
                        .filter(Boolean)
                        .join(" · "),
                    ],
                    ["项目名称", preview.facts.project],
                    ["收货地", preview.facts.shipTo],
                    [
                      "配送条件",
                      [
                        preview.facts.liftgate && "尾板卸货",
                        preview.facts.limited && "受限地址",
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    ],
                  ]
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                </dl>
              )}
              <button type="button" className="primary" disabled={!selectedRows.length} onClick={commit}>加入购物车 ({selectedRows.length})</button>
              <RecognitionTable label="识别结果" columns={previewColumns}
                empty={!preview.rows.length ? "没有匹配记录，可以输入附件里的完整型号。" : undefined}>
                {preview.rows.map((r, i) => {
                  const product=c[r.product];
                  const name=product?productName(product,"zh-CN"):"";
                  const description=product?catalogDescription(product,"zh-CN"):r.text;
                  return <tr className="rec-product-row" key={i}>
                    <td><div className="preview-model-choice"><input type="checkbox" aria-label={"选择商品 "+r.text}
                      disabled={!product} checked={!!product&&!r.excluded} onChange={e=>editRow(i,{excluded:!e.target.checked})}/>
                      <CatalogModelSelect aria-label={r.text+" 目录型号"} value={r.product} catalog={c} candidates={r.candidates}
                        locale="zh-CN" onSelectModel={id=>editRow(i,{product:id})}/></div></td>
                    <td data-full-text={name}>{name||"—"}</td>
                    <td data-full-text={description}>{description}</td>
                    <td>{r.qty}{!r.sure&&<small className="review-tag">核对数量</small>}</td>
                    <td>{product ? <StockBadge stock={stocks[product.id]} qty={r.qty}/> : "—"}</td>
                    <td>{product ? usd(product.priceCents * r.qty) : "—"}</td>
                  </tr>;
                })}
              </RecognitionTable>
              {preview.missed.length > 0 && (
                <p className="warning">
                  未匹配的内容　{preview.missed.join(" / ")}
                </p>
              )}
            </div>
          )}
          {mode === "search" && (
            <>
              <label className="field">
                商品名称或型号
                <input
                  type="search"
                  value={search}
                  onChange={(e) => searchSet(e.target.value)}
                  placeholder="搜索 MET-WTH-2430、工作台、水池…"
                />
              </label>
              <p className="muted">
                {!search
                  ? "输入关键词查看目录。"
                  : found.length
                    ? "找到 " +
                      found.length +
                      " 条，显示前 " +
                      Math.min(20, found.length) +
                      " 条。"
                    : "没有匹配的设备。"}
              </p>
              {found.slice(0, 20).map((p) => (
                <div key={p.id} className="itemrow">
                  <div className="grow">
                    <strong>{p.name}</strong>
                    <small>
                      <span className="mono">{p.sku}</span> · {p.detail}
                    </small>
                    <StockBadge stock={stocks[p.id]} qty={counts[p.id] || 1} />
                  </div>
                  <b>{usd(p.priceCents)}</b>
                  <input
                    aria-label={"加入数量 " + p.id}
                    className="qty"
                    type="number"
                    min="1"
                    max="9999"
                    value={counts[p.id] || 1}
                    onChange={(e) =>
                      countsSet({
                        ...counts,
                        [p.id]: Math.max(
                          1,
                          Math.min(9999, Number(e.target.value) || 1),
                        ),
                      })
                    }
                  />
                  <button
                    onClick={() =>
                      change({
                        ...d,
                        cart: mergeRows(d.cart, [
                          { product: p.id, qty: counts[p.id] || 1 },
                        ]),
                      })
                    }
                  >
                    加入
                  </button>
                </div>
              ))}
            </>
          )}
          {mode === "reorder" &&
            (last ? (
              <>
                <h3>{last.name}</h3>
                <p className="muted">
                  {last.id} · {new Date(last.created).toLocaleDateString()}
                </p>
                {last.quote.lines.map((r) => (
                  <div className="itemrow" key={r.product}>
                    <b>{r.qty} ×</b>
                    <div className="grow">
                      {r.sku}
                      <small>{r.name}</small>
                    </div>
                    <span>{usd(r.lineCents)}</span>
                  </div>
                ))}
                <button
                  className="primary"
                  onClick={() => {
                    change({ ...d, cart: mergeRows(d.cart, last.quote.lines) });
                    notify("上一份报价的设备已加入购物车");
                  }}
                >
                  把上一单加入购物车
                </button>
              </>
            ) : (
              <p className="muted">
                {history.length
                  ? "正在读取上一份报价…"
                  : "你还没有已保存的报价。保存第一份报价后，即可在这里复购。"}
              </p>
            ))}
          {mode === "email" && (
            <p className="form-hint">
              邮件中的设备型号和数量会列入预览，项目、收货地和配送要求也会一并提取。
              <br />
              同一型号有多种配置时，请按目录说明选择，再将设备加入购物车。
            </p>
          )}
        </article>
        <article className="panel">
          <Discount d={d} change={change} policy={policy} />
        </article>
      </section>
      <aside className="panel cart">
        <div className="section-head">
          <h2>你的购物车</h2>
          {d.cart.length > 0 && (
            <button onClick={() => change({ ...d, cart: [] })}>清空</button>
          )}
        </div>
        {!d.cart.length && <p className="muted">还没有直接加入的设备。</p>}
        {d.cart.map((r) => (
          <div className="cartline" key={r.product}>
            <div className="row-product">
              <strong>{c[r.product].name}</strong>
              <span className="mono">
                {c[r.product].sku} · {usd(c[r.product].priceCents)} / 件
              </span>{" "}
              <StockBadge stock={stocks[r.product]} qty={r.qty} />
            </div>
            <div className="controls">
              <button
                aria-label={"减少 " + r.product}
                onClick={() => setQty(r.product, r.qty - 1)}
              >
                −
              </button>
              <input
                className="qty"
                type="number"
                aria-label={"购物车数量 " + r.product}
                min="1"
                max="9999"
                key={r.product + "-" + r.qty}
                defaultValue={r.qty}
                onBlur={(e) =>
                  setQty(r.product, Math.max(1, Number(e.target.value) || 1))
                }
              />
              <button
                aria-label={"增加 " + r.product}
                onClick={() => setQty(r.product, r.qty + 1)}
              >
                +
              </button>
            </div>
            <b className="row-price">{usd(r.qty * c[r.product].priceCents)}</b>
            <button
              aria-label={"删除 " + r.product}
              onClick={() => setQty(r.product, 0)}
            >
              ×
            </button>
          </div>
        ))}
        {d.items.length > 0 && (
          <p className="note">
            平面图另有 {d.items.length} 件设备，一并计入报价。
          </p>
        )}
        <Totals d={d} c={c} />
      </aside>
    </div>
  );
}
