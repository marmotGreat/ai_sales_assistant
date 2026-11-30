import { useEffect, useRef } from "react";
import type { Page } from "../lib/model";

const labels: Partial<Record<Page, string>> = {
  room: "房间",
  plan: "布局",
  order: "你的订单",
  options: "配置",
  quote: "报价",
};

type Props = {
  name?: string;
  page: Page;
  steps: Page[];
  hasItems: boolean;
  touring: boolean;
  confirmingReset: boolean;
  onStep: (step: Page) => void;
  onReset: () => void;
  onRecords: () => void;
  onInventory: () => void;
  onAccount: () => void;
  onDocs: () => void;
  onSave: () => void;
  onSwitchMode: () => void;
};

export default function AppHeader(p: Props) {
  const menu = useRef<HTMLDetailsElement>(null);
  const isEntry = p.page === "welcome" || p.page === "choose";
  const steps = p.steps.filter((step) => step !== "check");
  const current = p.page === "check" ? "quote" : p.page;
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (menu.current && !menu.current.contains(e.target as Node))
        menu.current.open = false;
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  function run(action: () => void) {
    if (menu.current) menu.current.open = false;
    action();
  }
  return (
    <>
      <div className="site-banner">
        设备与目录价取自 FLO / MET / LIT 价格册。折扣和参考运费为演示数据。
      </div>
      <header className="apphead">
        <div className="brand">
          <span className="brandmark" aria-hidden="true" />
          <span>
            <strong>设备报价助手</strong>
            <small>规划设备布局，即时查看报价。</small>
          </span>
        </div>
        {isEntry ? (
          <span className="steps-gap" />
        ) : (
          <nav className="steps" aria-label="报价步骤">
            {steps.map((step, index) => (
              <button
                key={step}
                className={
                  index < steps.indexOf(current) ? "step done" : "step"
                }
                aria-current={current === step ? "step" : undefined}
                disabled={p.touring || (step === "quote" && !p.hasItems)}
                onClick={() => p.onStep(step === "quote" ? "check" : step)}
              >
                <span className="step-n">{index + 1}</span> {labels[step]}
              </button>
            ))}
          </nav>
        )}
        <div className="top-actions">
          {p.page !== "welcome" && !p.touring && (
            <button
              className={p.confirmingReset ? "chip reset-confirm" : "chip"}
              onClick={p.onReset}
            >
              {p.confirmingReset ? "确认新建？" : "重新开始"}
            </button>
          )}
          <button className="chip" onClick={p.onRecords}>
            我的布局与报价
          </button>
          {p.name ? (
            <details ref={menu} className="account-menu">
              <summary className="chip" title={p.name}>
                我的账户
              </summary>
              <div className="account-pop">
                <strong>{p.name}</strong>
                <button onClick={() => run(p.onInventory)}>库存维护</button>
                {!isEntry && !p.touring && (
                  <>
                    <button onClick={() => run(p.onSave)}>保存草稿</button>
                    <button onClick={() => run(p.onSwitchMode)}>
                      {p.steps.includes("plan") ? "直接下单" : "改用平面图"}
                    </button>
                  </>
                )}
                <button onClick={() => run(p.onDocs)}>设计说明</button>
                <button onClick={() => run(p.onAccount)}>退出</button>
              </div>
            </details>
          ) : (
            <button className="chip" onClick={p.onAccount}>
              登录
            </button>
          )}
        </div>
      </header>
    </>
  );
}
