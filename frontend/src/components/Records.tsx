import { useState } from "react";
import {
  amounts,
  api,
  Catalog,
  combined,
  Draft,
  findProducts,
  Layout,
  QuoteSummary,
  SavedQuote,
  Stock,
  Stocks,
  usd,
} from "../lib/model";
import { getRoomTemplate } from "../lib/readyMadeRooms";

export function Inventory({
  c,
  stocks,
  updated,
  notify,
}: {
  c: Catalog;
  stocks: Stocks;
  updated: (key: string, s: Stock) => void;
  notify: (s: string) => void;
}) {
  const [q, search] = useState("");
  const [id, select] = useState("");
  const [n, setN] = useState(""),
    [eta, setEta] = useState("");
  const [version, setVersion] = useState(0),
    [busy, setBusy] = useState(false);
  const list = findProducts(Object.values(c), q).slice(0, 30);
  function edit(key: string) {
    select(key);
    const s = stocks[key];
    setN(s?.onHand == null ? "" : String(s.onHand));
    setEta(s?.eta || "");
    setVersion(s?.version || 0);
  }
  async function save() {
    setBusy(true);
    try {
      const s = await api<Stock>("inventory/" + encodeURIComponent(id), "PUT", {
        onHand: n === "" ? null : Number(n),
        eta: eta || null,
        version,
      });
      updated(id, s);
      setVersion(s.version);
      notify("库存已保存");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2>库存与预计到货日</h2>
      <p className="muted">
        库存簿由登录同事共同维护。留空表示待确认，0 表示已确认无现货。
      </p>
      <label className="field">
        查找设备
        <input
          type="search"
          value={q}
          onChange={(e) => search(e.target.value)}
          placeholder="型号或名称"
        />
      </label>
      <div className="record-list">
        {list.map((p) => (
          <button
            className={id === p.id ? "picked" : ""}
            key={p.id}
            onClick={() => edit(p.id)}
          >
            <span>
              <b>{p.sku}</b>
              <small>{p.name}</small>
            </span>
            <span>{stocks[p.id]?.onHand ?? "待确认"}</span>
          </button>
        ))}
      </div>
      {id && (
        <form
          className="preview"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <h3>{c[id].sku}</h3>
          <p>{c[id].detail}</p>
          <div className="pair">
            <label className="field">
              现有数量
              <input
                type="number"
                min="0"
                max="10000000"
                step="1"
                value={n}
                onChange={(e) => setN(e.target.value)}
              />
            </label>
            <label className="field">
              预计到货日期
              <input
                type="date"
                value={eta}
                onChange={(e) => setEta(e.target.value)}
              />
            </label>
          </div>
          {stocks[id]?.editor && (
            <small>
              上次更新　{stocks[id].editor} ·{" "}
              {new Date(stocks[id].changed || "").toLocaleString()}
            </small>
          )}
          <button className="primary" disabled={busy}>
            保存库存
          </button>
        </form>
      )}
    </>
  );
}
export function Records({
  d,
  c,
  layouts,
  quotes,
  reload,
  restore,
  view,
  notify,
}: {
  d: Draft;
  c: Catalog;
  layouts: Layout[];
  quotes: QuoteSummary[];
  reload: () => Promise<void>;
  restore: (d: Draft) => void;
  view: (q: SavedQuote) => void;
  notify: (s: string) => void;
}) {
  const [name, setName] = useState(d.project || ""),
    [tab, tabSet] = useState<"layouts" | "quotes">("layouts"),
    [compare, setCompare] = useState<string[]>([]),
    [removing, setRemoving] = useState("");
  const [busy, setBusy] = useState(false);
  const plans = [
    { id: "current", name: "当前草稿", draft: d, created: "" },
    ...layouts,
  ];
  const selected = plans.filter((x) => compare.includes(x.id));
  async function save() {
    setBusy(true);
    try {
      await api("layouts", "POST", { name, draft: d });
      await reload();
      notify("布局已保存");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function del(id: string) {
    try {
      await api("layouts/" + id, "DELETE", {});
      setRemoving("");
      setCompare(compare.filter((x) => x !== id));
      await reload();
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <>
      <h2>我的布局与报价</h2>
      <div className="tabs">
        <button
          aria-selected={tab === "layouts"}
          onClick={() => tabSet("layouts")}
        >
          布局
        </button>
        <button
          aria-selected={tab === "quotes"}
          onClick={() => tabSet("quotes")}
        >
          报价
        </button>
      </div>
      {tab === "layouts" ? (
        <>
          <form
            className="actions"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <label className="field grow">
              布局名称
              <input
                value={name}
                maxLength={100}
                required
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button disabled={busy || !name.trim()} className="primary">
              保存当前布局
            </button>
          </form>
          {plans.map((x) => (
            <div className="itemrow" key={x.id}>
              <label className="grow">
                <input
                  type="checkbox"
                  checked={compare.includes(x.id)}
                  onChange={(e) =>
                    setCompare(
                      e.target.checked
                        ? [...compare, x.id]
                        : compare.filter((k) => k !== x.id),
                    )
                  }
                />{" "}
                {x.name}
                <small>
                  {x.draft.room.template &&
                    getRoomTemplate(x.draft.room)?.name + " · "}
                  {x.draft.items.length} 件已摆设备 · {x.draft.cart.length}{" "}
                  种购物车设备
                  {x.created
                    ? " · " + new Date(x.created).toLocaleDateString()
                    : ""}
                </small>
              </label>
              {x.id !== "current" && (
                <>
                  <button onClick={() => restore(x.draft)}>恢复</button>
                  <button
                    onClick={() =>
                      removing === x.id ? del(x.id) : setRemoving(x.id)
                    }
                  >
                    {removing === x.id ? "确认删除" : "删除"}
                  </button>
                </>
              )}
            </div>
          ))}
          <h3>比较布局</h3>
          {selected.length < 2 ? (
            <p className="muted">勾选至少两个布局，可包含当前草稿。</p>
          ) : (
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>项目</th>
                    {selected.map((p) => (
                      <th key={p.id}>{p.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    [
                      "房间",
                      (x: Draft) =>
                        x.room.width / 12 + " × " + x.room.depth / 12 + " ft",
                    ],
                    ["已摆设备", (x: Draft) => String(x.items.length)],
                    ...(selected.some((x) => x.draft.room.template)
                      ? [
                          [
                            "房型",
                            (x: Draft) =>
                              getRoomTemplate(x.room)?.name || "自定义",
                          ],
                        ]
                      : []),
                    [
                      "合计数量",
                      (x: Draft) =>
                        String(combined(x).reduce((n, l) => n + l.qty, 0)),
                    ],
                    ["商品净额", (x: Draft) => usd(amounts(x, c).net)],
                  ].map(([k, f]) => (
                    <tr key={String(k)}>
                      <th>{String(k)}</th>
                      {selected.map((x) => (
                        <td key={x.id}>
                          {(f as (d: Draft) => string)(x.draft)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          {!quotes.length && <p className="muted">还没有保存报价。</p>}
          {quotes.map((q) => (
            <div className="itemrow" key={q.id}>
              <div className="grow">
                <b>{q.name}</b>
                <small>
                  {q.id} · {new Date(q.created).toLocaleDateString()}
                </small>
              </div>
              <b>{usd(q.totalCents)}</b>
              <button
                onClick={async () => {
                  try {
                    view(await api<SavedQuote>("quotes/" + q.id));
                  } catch (e) {
                    notify((e as Error).message);
                  }
                }}
              >
                查看
              </button>
            </div>
          ))}
        </>
      )}
    </>
  );
}
