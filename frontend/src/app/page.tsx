"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { editablePlan } from "../lib/readyMadeRooms";
import Order from "../components/Order";
import Planner, { automatic, RoomSetup } from "../components/Planner";
import { Inventory, Records } from "../components/Records";
import { Check, Options, QuoteDoc } from "../components/Quote";
import DesignDocPanel from "../components/DesignDocPanel";
import AppHeader from "../components/AppHeader";
import AccountDialog from "../components/AccountDialog";
import {
  api,
  Catalog,
  combined,
  Draft,
  empty,
  Layout,
  Page,
  Policy,
  Product,
  Quote,
  QuoteSummary,
  SavedQuote,
  Stocks,
  uid,
  usd,
} from "../lib/model";

type User = { id: number; name: string };
type Drawer = "records" | "inventory" | "history" | null;
type EntryIntent = "login" | "records" | "tour" | Draft["mode"];
const titles: Record<Page, string> = {
  welcome: "规划你的餐饮设备布局，即时查看报价",
  choose: "你想通过哪种方式开始这份设备报价？",
  room: "设置房间与入口",
  plan: "摆放设备",
  order: "告诉我们你需要什么",
  options: "选择设备配置",
  check: "核查库存",
  quote: "设备报价单",
};
const stageOrder: Page[] = ["order", "options", "check", "quote"];
const stagePlan: Page[] = ["room", "plan", "options", "check", "quote"];

function plannerEntry(owner: number | null): { page: Page; depth: number; mode?: Draft["mode"] } {
  const entry = history.state?.lxPlanner;
  if (entry && Object.hasOwn(titles, entry.page) && Number.isSafeInteger(entry.depth) && entry.depth >= 0 &&
      (entry.owner === owner || entry.page === "welcome" || entry.page === "choose")) return entry;
  return { page: "welcome", depth: 0 };
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(false);
  const [authIntent, setAuthIntent] = useState<EntryIntent | null>(null);
  const [d, setD] = useState<Draft>(empty),
    [c, setC] = useState<Catalog>({}),
    [stocks, setStocks] = useState<Stocks>({});
  const [policy, setPolicy] = useState<Policy>({
    discounts: [0, 5, 10],
    mockFreightCents: 5000,
    currency: "USD",
    defaultDiscount: 0,
  });
  const [layouts, setLayouts] = useState<Layout[]>([]),
    [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [page, setPage] = useState<Page>("welcome"),
    [drawer, setDrawer] = useState<Drawer>(null),
    [doc, setDoc] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null),
    [saved, setSaved] = useState<SavedQuote | null>(null),
    [viewed, setViewed] = useState<SavedQuote | null>(null);
  const [busy, setBusy] = useState(false),
    [checking, setChecking] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [saving, setSaving] = useState(""),
    [tour, setTour] = useState<number | null>(null);
  const [resetting, setResetting] = useState(false);
  const [restoredPlan, setRestoredPlan] = useState(0);
  const plannerOwner = useRef<number | null>(null);
  const tourBackup = useRef<Draft | null>(null),
    version = useRef(0),
    pending = useRef<Draft | null>(null),
    inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    sessionGen = useRef(0),
    saveId = useRef(""),
    conflict = useRef(false);
  const notify = useCallback((s: string) => setMessage(s), []);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => setMessage(""), 4500);
      return () => clearTimeout(t);
    }
  }, [message]);
  const reload = useCallback(async () => {
    const [ls, qs] = await Promise.all([
      api<{ layouts: Layout[] }>("layouts"),
      api<{ quotes: QuoteSummary[] }>("quotes"),
    ]);
    setLayouts(ls.layouts);
    setQuotes(qs.quotes);
  }, []);
  async function boot(u: User, intent: EntryIntent = "login") {
    const gen = ++sessionGen.current;
    const [products, draft, inventory, ls, qs] = await Promise.all([
      api<{ products: Product[]; policy: Policy }>("catalog"),
      api<{ version: number; draft: Draft }>("draft"),
      api<{ inventory: Stocks }>("inventory"),
      api<{ layouts: Layout[] }>("layouts"),
      api<{ quotes: QuoteSummary[] }>("quotes"),
    ]);
    if (gen !== sessionGen.current) return;
    setC(Object.fromEntries(products.products.map((p) => [p.id, p])));
    setPolicy(products.policy);
    const editable=editablePlan(draft.draft);
    setD(editable);
    version.current = draft.version;
    pending.current = null;
    conflict.current = false;
    setSaving("");
    setStocks(inventory.inventory);
    setLayouts(ls.layouts);
    setQuotes(qs.quotes);
    setQuote(null);
    setSaved(null);
    setViewed(null);
    setDrawer(intent === "records" ? "records" : null);
    plannerOwner.current = u.id;
    setPage(plannerEntry(u.id).page);
    setUser(u);
    setReady(true);
    setAuthIntent(null);
    if (intent === "plan" || intent === "quick") {
      change({ ...editable, mode: intent });
      navigate(intent === "plan" ? "room" : "order");
    } else if (intent === "tour") startTour(editable);
  }
  useEffect(() => {
    let active = true;
    api<{ user: User | null }>("session")
      .then(async (r) => {
        if (!active) return;
        if (r.user) await boot(r.user);
        else { setPage(plannerEntry(null).page); setReady(true); }
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          setReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDrawer(null);
        setDoc(false);
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    function before() {
      opened = Array.from(
        document.querySelectorAll<HTMLDetailsElement>(
          "details.quote-plan:not([open])",
        ),
      );
      opened.forEach((el) => (el.open = true));
    }
    function after() {
      opened.forEach((el) => (el.open = false));
      opened = [];
    }
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  async function authenticate(
    name: string,
    password: string,
    mode: "login" | "register",
  ) {
    const result = await api<{ user: User }>(mode, "POST", { name, password });
    await boot(result.user, authIntent ?? "login");
  }
  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (inFlight.current) return inFlight.current;
    if (conflict.current) throw new Error("草稿有新版，请刷新后再编辑。");
    if (!pending.current) return;
    const work = async () => {
      let current: Draft | null = null;
      try {
        while (pending.current) {
          current = pending.current;
          pending.current = null;
          setSaving("正在保存草稿…");
          const result = await api<{ version: number }>("draft", "PUT", {
            version: version.current,
            draft: current,
          });
          version.current = result.version;
        }
        setSaving("草稿已保存");
      } catch (e) {
        if (!pending.current) pending.current = current;
        const text = (e as Error).message;
        conflict.current = text.includes("另一个窗口");
        setSaving(text);
        throw e;
      }
    };
    const promise = work();
    inFlight.current = promise;
    try {
      await promise;
    } finally {
      inFlight.current = null;
    }
  }, []);
  function change(next: Draft) {
    setD(next);
    setSaved(null);
    saveId.current = "";
    setQuote(null);
    if (tourBackup.current) return;
    pending.current = next;
    setSaving("草稿待保存");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(
      () => flush().catch((e) => notify(e.message)),
      450,
    );
  }
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (pending.current || inFlight.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);
  function showPage(p: Page) {
    setResetting(false);
    setError("");
    setMessage("");
    setPage(p);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function navigate(p: Page) {
    if (!tourBackup.current) {
      const owner = plannerOwner.current, entry = plannerEntry(owner);
      if (!history.state?.lxPlanner) history.replaceState({ ...history.state, lxPlanner: { ...entry, owner } }, "");
      if (entry.page !== p) {
        const mode = p === "room" || p === "plan" ? "plan" : p === "order" ? "quick" : d.mode;
        history.pushState({ lxPlanner: { page: p, depth: entry.depth + 1, mode, owner } }, "");
      }
    }
    showPage(p);
  }
  function stepBack() {
    if (plannerEntry(plannerOwner.current).depth > 0) history.back();
    else showPage("welcome");
  }
  useEffect(() => {
    function restore() {
      const entry = plannerEntry(plannerOwner.current);
      const draft = tourBackup.current ?? d;
      if (tourBackup.current) { tourBackup.current = null; setTour(null); setD(draft); }
      if (user && entry.mode && entry.mode !== draft.mode) change({ ...draft, mode: entry.mode });
      setDrawer(null); setViewed(null); showPage(entry.page);
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [d, user]);
  function choose(mode: Draft["mode"]) {
    if (!user) {
      setAuthIntent(mode);
      return;
    }
    change({ ...d, mode });
    navigate(mode === "plan" ? "room" : "order");
  }
  async function logout() {
    try {
      await flush();
      await api("logout", "POST", {});
      sessionGen.current++;
      setUser(null);
      setDrawer(null);
      setDoc(false);
      setD(empty());
      setC({});
      setStocks({});
      setQuotes([]);
      setLayouts([]);
      setViewed(null);
      setSaved(null);
      setQuote(null);
      tourBackup.current = null;
      setTour(null);
      setMessage("");
      setError("");
      setAuthIntent(null);
      plannerOwner.current = null;
      history.replaceState({ ...history.state, lxPlanner: { page: "welcome", depth: 0, owner: null } }, "");
      setPage("welcome");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    if (!user || page !== "check") return;
    let active = true;
    setChecking(true);
    api<{ inventory: Stocks }>("inventory")
      .then((s) => {
        if (active) setStocks(s.inventory);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [page, user]);
  useEffect(() => {
    if (!user || page !== "quote" || saved) return;
    let active = true;
    setQuote(null);
    api<Quote>("quote-preview", "POST", { draft: d })
      .then((q) => {
        if (active) setQuote(q);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [d, page, user, saved]);
  async function storeQuote() {
    if (!saveId.current) saveId.current = uid();
    setBusy(true);
    try {
      const record = await api<SavedQuote>("quotes", "POST", {
        draft: d,
        requestId: saveId.current,
      });
      setSaved(record);
      setQuote(record.quote);
      await reload();
      notify("报价已保存到你的账户");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function startTour(previous: Draft = d) {
    tourBackup.current = previous;
    setTour(0);
    const next = empty();
    next.mode = "plan";
    next.project = "设备布局演示";
    setD(next);
    setSaved(null);
    navigate("room");
  }
  function endTour() {
    const old = tourBackup.current;
    if (old) setD(old);
    tourBackup.current = null;
    setTour(null);
    setQuote(null);
    navigate("welcome");
  }
  function advanceTour() {
    if (tour === null) return;
    if (tour === 5) {
      endTour();
      return;
    }
    const next = tour + 1;
    setTour(next);
    if (next === 1) {
      setD({ ...d, items: automatic(d.room, c) });
      navigate("plan");
    }
    if (next === 2) {
      navigate("options");
    }
    if (next === 3) {
      setD({ ...d, discount: policy.discounts.includes(5) ? 5 : 0 });
      navigate("check");
    }
    if (next === 4 || next === 5) navigate("quote");
  }
  const path = d.mode === "plan" ? stagePlan : stageOrder,
    idx = path.indexOf(page);
  const hasItems = combined(d).length > 0;
  const next = idx >= 0 && idx < path.length - 1 ? path[idx + 1] : null;
  const currentQuote = saved?.quote || quote;
  function showRecords() {
    if (!user) {
      setAuthIntent("records");
      return;
    }
    setDrawer("records");
    reload().catch((e) => notify(e.message));
  }
  function showInventory() {
    setDrawer("inventory");
    api<{ inventory: Stocks }>("inventory")
      .then((result) => setStocks(result.inventory))
      .catch((e) => notify(e.message));
  }
  function resetDraft() {
    if (!user) {
      navigate("welcome");
      return;
    }
    if (!resetting) {
      setResetting(true);
      return;
    }
    change(empty());
    navigate("choose");
    notify("已新建空白草稿，保存的记录可在个人布局与报价中查看。");
  }
  function saveDraft() {
    if (!pending.current) pending.current = d;
    flush()
      .then(() => notify("草稿已保存"))
      .catch((e) => notify(e.message));
  }
  const nextLabel: Partial<Record<Page, string>> = {
    plan: "下一步：摆放设备",
    options: "下一步：选择配置",
    check: "下一步：核查库存",
    quote: "查看报价",
  };
  const descriptions: Partial<Record<Page, string>> = {
    order:
      "粘贴邮件、描述需求、搜索型号或导入清单，所选设备会汇入同一份购物车和报价。",
    options: "按目录选择设备型号，查看改型后的单价和金额。",
    check: "逐项核对所需数量、现有库存与预计到货日期。",
    quote: "查看每项设备的净价、库存和交期。参考运费单列，报价合计为商品净额。",
  };
  return (
    <div className={doc ? "app docs-open" : "app"}>
      <AppHeader
        page={page}
        name={user?.name}
        steps={path}
        hasItems={hasItems}
        touring={tour !== null}
        confirmingReset={resetting}
        onStep={navigate}
        onReset={resetDraft}
        onRecords={showRecords}
        onInventory={showInventory}
        onAccount={() => (user ? void logout() : setAuthIntent("login"))}
        onDocs={() => setDoc(true)}
        onSave={saveDraft}
        onSwitchMode={() => choose(d.mode === "plan" ? "quick" : "plan")}
      />
      <main className={"container page-" + page}>
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
        {page === "welcome" ? (
          <section className="entry-page">
            <div className="welcome">
              <h1>
                <span>规划你的餐饮设备布局，</span>
                <span>即时查看报价</span>
              </h1>
              <p className="lede">
                摆放所需设备，或直接列出采购清单，即可核对库存并生成一份报价。
              </p>
              <button
                className="primary large"
                disabled={!ready}
                onClick={() => navigate("choose")}
              >
                开始
              </button>
              <button
                className="textbtn"
                disabled={!ready}
                onClick={() => (user ? startTour() : setAuthIntent("tour"))}
              >
                看一遍购买演示
              </button>
              {user && (hasItems || d.room.template) && (
                <button
                  className="textbtn"
                  onClick={() => navigate(d.mode === "plan" ? "plan" : "order")}
                >
                  继续上次草稿
                </button>
              )}
            </div>
          </section>
        ) : page === "choose" ? (
          <section className="entry-page">
            <h1 className="choose-title">{titles.choose}</h1>
            <div className="choice">
              <button onClick={() => choose("plan")}>
                <strong>帮我规划房间</strong>
                <small>设置房间尺寸，摆放设备，再查看这份布局的报价。</small>
                <span aria-hidden="true">→</span>
              </button>
              <button onClick={() => choose("quick")}>
                <strong>我知道需要什么</strong>
                <small>从询价邮件、文字描述、设备型号或上次报价开始。</small>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </section>
        ) : (
          user && (
            <>
              {tour === null && (page === "room" || page === "order") && (
                <p className="switch-line">
                  {d.mode === "quick"
                    ? "想看看设备在房间里怎么摆？"
                    : "已经知道要采购哪些设备？"}{" "}
                  <button
                    className="textbtn"
                    onClick={() =>
                      choose(d.mode === "quick" ? "plan" : "quick")
                    }
                  >
                    {d.mode === "quick"
                      ? "改用平面图摆放"
                      : "跳过平面图，直接下单"}
                  </button>
                </p>
              )}
              {page !== "room" && page !== "plan" && (
                <div className="pagehead">
                  <h1>{titles[page]}</h1>
                  <p className="lede">{descriptions[page]}</p>
                </div>
              )}
              {page === "order" && (
                <Order
                  d={d}
                  change={change}
                  c={c}
                  stocks={stocks}
                  policy={policy}
                  history={quotes}
                  notify={notify}
                />
              )}
              {page === "room" && (
                <RoomSetup
                  d={d}
                  change={change}
                  c={c}
                  policy={policy}
                  openPlan={() => navigate("plan")}
                />
              )}
              {page === "plan" && (
                <Planner key={restoredPlan} d={d} change={change} c={c} />
              )}
              {page === "options" && (
                <Options
                  d={d}
                  c={c}
                  policy={policy}
                  stocks={stocks}
                  change={change}
                />
              )}
              {page === "check" && (
                <Check d={d} c={c} stocks={stocks} busy={checking} />
              )}
              {page === "quote" && (
                <div className="columns">
                  <div>
                    <article className="panel">
                      {currentQuote ? (
                        <QuoteDoc
                          d={saved?.draft || d}
                          c={c}
                          q={currentQuote}
                          id={saved?.id}
                          created={saved?.created}
                          issuedBy={user.name}
                          recheck={saved ? undefined : () => navigate("check")}
                        />
                      ) : (
                        <p>正在核算报价…</p>
                      )}
                    </article>
                  </div>
                  <aside className="quote-side no-print">
                    {currentQuote && (
                      <article className="panel">
                        <h2>报价汇总</h2>
                        <div className="totals">
                          <div>
                            <span>商品原价</span>
                            <strong>{usd(currentQuote.subtotalCents)}</strong>
                          </div>
                          <div>
                            <span>模拟折扣（{currentQuote.discountPct}%）</span>
                            <span>− {usd(currentQuote.discountCents)}</span>
                          </div>
                          <div className="sum">
                            <b>商品净额</b>
                            <strong>{usd(currentQuote.totalCents)}</strong>
                          </div>
                          <small>
                            模拟参考运费 {usd(currentQuote.mockFreightCents)} ·
                            运费另计
                          </small>
                        </div>
                        <div className="actions">
                          <button
                            className="ghost"
                            onClick={() => window.print()}
                          >
                            打印 / PDF
                          </button>
                        </div>
                      </article>
                    )}
                    <article className="panel">
                      <h2>报价资料</h2>
                      {(
                        [
                          ["project", "项目名称"],
                          ["company", "客户单位"],
                          ["contact", "联系人"],
                          ["shipTo", "收货地址"],
                        ] as const
                      ).map(([key, label]) => (
                        <label className="field" key={key}>
                          {label}
                          <input
                            maxLength={160}
                            value={d[key]}
                            onChange={(e) =>
                              change({ ...d, [key]: e.target.value })
                            }
                          />
                        </label>
                      ))}
                    </article>
                    <article className="panel">
                      <h2>配送条件</h2>
                      {(
                        [
                          ["liftgate", "需要尾板卸货"],
                          ["limited", "受限地址"],
                        ] as const
                      ).map(([key, label]) => (
                        <label className="check" key={key}>
                          <input
                            type="checkbox"
                            checked={d[key]}
                            onChange={(e) =>
                              change({ ...d, [key]: e.target.checked })
                            }
                          />
                          {label}
                        </label>
                      ))}
                    </article>
                  </aside>
                </div>
              )}
            </>
          )
        )}
      </main>
      {tour !== null ? (
        <aside className="tour panel">
          <div className="section-head">
            <b>购买演示</b>
            <small>{tour + 1} / 6</small>
          </div>
          <p>
            {
              [
                "设置房间尺寸与门位。",
                "从附件设备生成布局，尝试拖动、旋转。",
                "按目录选择同系列型号。",
                "查看同事维护的库存及到货日。",
                "核对折后商品净额和参考运费。",
                "报价可以保存到本人的账号并打印。",
              ][tour]
            }
          </p>
          <progress value={tour + 1} max={6} aria-label="演示进度" />
          <div className="actions">
            <button onClick={endTour}>退出演示</button>
            <button className="primary" onClick={advanceTour}>
              {tour === 5 ? "完成" : "下一步"}
            </button>
          </div>
        </aside>
      ) : (
        page !== "welcome" && (
          <footer className="footnav no-print">
            <button className="ghost" data-step-back onClick={stepBack}>
              返回上一步
            </button>
            <div className="foot-actions">
              {user && page !== "choose" && (
                <small className="save-state" role="status">
                  {saving}
                </small>
              )}
              {conflict.current && user && (
                <button onClick={() => window.location.reload()}>
                  刷新草稿
                </button>
              )}
              {page === "plan" && (
                <button className="ghost" onClick={showRecords}>
                  保存布局
                </button>
              )}
              {next && (
                <button
                  className="primary"
                  disabled={
                    ((next === "check" || next === "quote") && !hasItems) ||
                    checking
                  }
                  onClick={() => navigate(next)}
                >
                  {nextLabel[next] || "下一步"}
                </button>
              )}
              {page === "quote" && (
                <>
                  <button
                    className="ghost"
                    disabled={!currentQuote}
                    onClick={() => window.print()}
                  >
                    打印 / PDF
                  </button>
                  <button
                    className="primary"
                    disabled={busy || !!saved || !currentQuote || !hasItems}
                    onClick={storeQuote}
                  >
                    {saved ? "报价已保存" : "保存这份报价"}
                  </button>
                </>
              )}
            </div>
          </footer>
        )
      )}
      {authIntent && !user && (
        <AccountDialog
          authenticate={authenticate}
          close={() => setAuthIntent(null)}
        />
      )}
      {doc && user && <DesignDocPanel close={() => setDoc(false)} />}
      {drawer && user && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrawer(null);
          }}
        >
          <aside
            className={"drawer " + (drawer === "history" ? "wide" : "")}
            role="dialog"
            aria-modal="true"
          >
            <div className="dialogbar">
              <button onClick={() => setDrawer(null)}>关闭</button>
            </div>
            {drawer === "inventory" && (
              <Inventory
                c={c}
                stocks={stocks}
                updated={(k, s) => setStocks((old) => ({ ...old, [k]: s }))}
                notify={notify}
              />
            )}
            {drawer === "records" && (
              <Records
                d={d}
                c={c}
                layouts={layouts}
                quotes={quotes}
                reload={reload}
                notify={notify}
                restore={(v) => {
                  setRestoredPlan((value) => value + 1);
                  change(editablePlan(v));
                  setDrawer(null);
                  navigate(v.mode === "quick" ? "order" : "plan");
                }}
                view={(q) => {
                  setViewed(q);
                  setDrawer("history");
                }}
              />
            )}
            {drawer === "history" && viewed && (
              <>
                <QuoteDoc
                  d={viewed.draft}
                  q={viewed.quote}
                  id={viewed.id}
                  issuedBy={user.name}
                  created={viewed.created}
                  c={c}
                />
                <button onClick={() => window.print()}>打印 / PDF</button>
              </>
            )}
          </aside>
        </div>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  );
}
