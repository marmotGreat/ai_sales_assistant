import {
  Catalog,
  clampPiece,
  combined,
  Draft,
  families,
  mergeRows,
  Policy,
  Quote,
  Stocks,
  usd,
} from "../lib/model";
import { Board } from "./Planner";
import { getRoomTemplate } from "../lib/readyMadeRooms";
import { Discount, Totals } from "./Order";
import { StockBadge } from "./Fields";
import { categoryName } from "../lib/productText";
import { catalogVariants, variantLabel } from "../lib/productVariants";

export function Options({
  d,
  c,
  policy,
  change,
  stocks,
}: {
  d: Draft;
  c: Catalog;
  policy: Policy;
  change: (d: Draft) => void;
  stocks: Stocks;
}) {
  const rows = d.mode === "quick" ? d.cart : combined({ ...d, cart: [] });
  function replace(key: string, next: string) {
    if (!next || key === next) return;
    if (d.mode === "quick")
      change({
        ...d,
        cart: mergeRows(
          [],
          d.cart.map((r) => (r.product === key ? { ...r, product: next } : r)),
        ),
      });
    else
      change({
        ...d,
        items: d.items.map((i) =>
          i.product === key
            ? clampPiece({ ...i, product: next }, d.room, c)
            : i,
        ),
      });
  }
  const rowView = (r: (typeof rows)[number]) => {
    const p = c[r.product];
    const variants = catalogVariants(p, c);
    const candidates = d.mode === "quick" ? variants : variants.filter(a => a.placeable);
    return (
      <div key={r.product} className="variant">
        <div className="variant-head">
          <b className="row-count">{r.qty} ×</b>
          <div className="grow">
            <strong>{p.name}</strong>
            <span className="mono">
              {p.sku} · {usd(p.priceCents)} / 件
            </span>{" "}
            <StockBadge stock={stocks[p.id]} qty={r.qty} />
          </div>
          <b className="row-price">{usd(p.priceCents * r.qty)}</b>
        </div>
        {candidates.length > 1 ? (
          <div className="variant-fields">
            <label className="field">
              同系列型号
              <select
                value={r.product}
                onChange={(e) => replace(r.product, e.target.value)}
              >
                {candidates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {variantLabel(a, "zh-CN")}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <p className="form-hint">该系列只有这一条目录记录。</p>
        )}
      </div>
    );
  };
  if (!rows.length)
    return (
      <p className="note">
        当前尚未添加设备。可返回布局或订单录入添加商品。
      </p>
    );
  if (d.mode === "plan")
    return (
      <div className="option-groups">
        {Array.from(new Set(rows.map((r) => c[r.product].category))).map(
          (group) => (
            <article className="panel" key={group}>
              <div className="section-head">
                <h2>{families[group] || group}</h2>
                <small>
                  {rows.filter((r) => c[r.product].category === group).length}{" "}
                  个型号
                </small>
              </div>
              {rows.filter((r) => c[r.product].category === group).map(rowView)}
            </article>
          ),
        )}
        <article className="panel">
          <Discount d={d} change={change} policy={policy} />
        </article>
      </div>
    );
  return (
    <div className="columns">
      <article className="panel">{rows.map(rowView)}</article>
      <aside className="panel cart">
        <h2>你的购物车</h2>
        {d.items.length > 0 && (
          <p className="note">
            平面图另有 {d.items.length} 件设备，一并计入报价。
          </p>
        )}
        <Totals d={d} c={c} />
        <details className="discount-detail">
          <summary>更改报价折扣</summary>
          <Discount d={d} change={change} policy={policy} />
        </details>
      </aside>
    </div>
  );
}
export function Check({
  d,
  c,
  stocks,
  busy,
}: {
  d: Draft;
  c: Catalog;
  stocks: Stocks;
  busy: boolean;
}) {
  const lines = combined(d);
  return (
    <article className="panel stock-panel">
      <progress
        max={Math.max(1, lines.length)}
        value={busy ? 0 : lines.length}
        aria-label="库存核查进度"
      />
      <p className="stock-count" aria-live="polite">
        {busy
          ? "正在读取本地库存簿…"
          : "已核对 " + lines.length + " / " + lines.length + " 项"}
      </p>
      {!lines.length && <p>请先添加设备。</p>}
      {lines.map((x) => (
        <div className="itemrow" key={x.product}>
          <b>{x.qty} ×</b>
          <div className="grow">
            <strong>{c[x.product].name}</strong>
            <span className="mono">{c[x.product].sku}</span>
          </div>
          <span className="check-status">
            {busy ? (
              "读取中"
            ) : (
              <StockBadge stock={stocks[x.product]} qty={x.qty} />
            )}
          </span>
        </div>
      ))}
      <small>库存和到货日由同事维护。保存报价时保留本次核对结果。</small>
    </article>
  );
}
export function QuoteDoc({
  d,
  c,
  q,
  id,
  created,
  issuedBy,
  recheck,
}: {
  d: Draft;
  c: Catalog;
  q: Quote;
  id?: string;
  created?: string;
  issuedBy?: string;
  recheck?: () => void;
}) {
  const inStock = q.lines.filter((line) => line.stockStatus === "in").length;
  const short = q.lines.filter((line) => line.stockStatus === "short").length;
  const unknown = q.lines.length - inStock - short;
  const categories = new Map<string, number>();
  for (const line of q.lines) {
    const key = line.category ?? c[line.product]?.category ?? "";
    categories.set(key, (categories.get(key) ?? 0) + line.lineCents);
  }
  const preset = getRoomTemplate(d.room);
  const stockCounts = [
    inStock > 0 && inStock + " 项可供货",
    short > 0 && short + " 项库存不足",
    unknown > 0 && unknown + " 项待同事确认",
  ]
    .filter(Boolean)
    .join("，");
  return (
    <div className="quote-paper">
      <div className="quote-head">
        <div>
          <strong className="quote-issuer">设备报价助手</strong>
          <small>FLO · MET · LIT 商品目录</small>
        </div>
        <div className="quote-title">
          <strong>报价单</strong>
          <span>{new Date(created || Date.now()).toLocaleDateString()}</span>
        </div>
      </div>
      <div className="quote-parties">
        <section>
          <h3>报价给</h3>
          <p>
            <strong>{d.company || "—"}</strong>
          </p>
          <p>{d.contact}</p>
        </section>
        <section>
          <h3>项目 / 收货地</h3>
          <p>
            <strong>{d.project || "—"}</strong>
          </p>
          <p>{d.shipTo}</p>
        </section>
        <section>
          <h3>制单人</h3>
          <p>{issuedBy || "—"}</p>
        </section>
      </div>
      <p className="quote-ref">{id || "报价预览"}</p>
      {q.lines.length > 0 && (
        <div
          className={
            "quote-stock " +
            (inStock === q.lines.length ? "space-ok" : "warning")
          }
        >
          <strong>库存核对</strong>　{stockCounts}。
          {recheck && (
            <div className="no-print">
              <button className="small-btn" onClick={recheck}>
                重新核查库存
              </button>
            </div>
          )}
        </div>
      )}
      <div className="tablewrap">
        <table className="quote-lines">
          <thead>
            <tr>
              <th>商品名</th>
              <th>描述</th>
              <th>Model ID</th>
              <th className="num">数量</th>
              <th className="num">单价</th>
              <th className="num">折后金额</th>
            </tr>
          </thead>
          <tbody>{q.lines.map((line) => (
              <tr key={line.product}>
                <td>
                  <strong>{line.name}</strong>
                  <StockBadge
                    stock={{ onHand: line.onHand, eta: line.eta, version: 0 }}
                    qty={line.qty}
                  />
                </td>
                <td>{line.detail || "—"}</td>
                <td>{line.sku}</td>
                <td className="num">{line.qty}</td>
                <td className="num">{usd(line.listCents)}</td>
                <td className="num"><strong>{usd(line.lineCents)}</strong><small>折前 {usd(line.listCents * line.qty)}</small></td>
              </tr>
          ))}</tbody>
          <tbody className="quote-summary">
            {categories.size>0&&<tr><th colSpan={6}>各品类折后合计</th></tr>}
            {Array.from(categories, ([key, amount]) => <tr key={key}>
              <td colSpan={5}>{key ? categoryName(key, "zh-CN") : "其他商品"}</td><td className="num">{usd(amount)}</td>
            </tr>)}
            <tr><td colSpan={5}>折前商品合计</td><td className="num">{usd(q.subtotalCents)}</td></tr>
            <tr><td colSpan={5}>折扣 {q.discountPct}%</td><td className="num">{usd(-q.discountCents || 0)}</td></tr>
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={5} className="num">
                报价合计 · USD
              </th>
              <td className="num">{usd(q.totalCents)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="quote-notes">
        <strong>价格与交付</strong>
        <p>运费另计。模拟参考运费 {usd(q.mockFreightCents)}。</p>
      </div>
      {(d.liftgate || d.limited) && (
        <p>
          配送条件　
          {[d.liftgate && "尾板卸货", d.limited && "受限地址"]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {(d.items.length > 0 || preset) && (
        <details className="quote-plan">
          <summary>查看随附平面图</summary>
          <div className="print-only">
            <h2>设备平面图</h2>
            <p>
              房间 {d.room.width / 12} × {d.room.depth / 12} 英尺
            </p>
          </div>
          <Board room={d.room} items={d.items} c={c} />
          {d.items.length > 0 && (
            <ol
              className="print-only plan-legend"
              aria-label="图中编号与设备型号"
            >
              {d.items.map((item) => (
                <li key={item.key}>{c[item.product].sku}</li>
              ))}
            </ol>
          )}
        </details>
      )}
    </div>
  );
}
