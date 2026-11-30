import { useEffect, useState, type ReactNode } from "react";
import { useText } from "./model";

function Sweep() {
  return <span aria-hidden="true" className="lx-scan-travel"><i/></span>;
}

export function DocumentScan({busy}: {busy: boolean}) {
  const [firstPass, setFirstPass] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setFirstPass(false), 1250);
    return () => window.clearTimeout(timer);
  }, []);
  return firstPass || busy ? <span className="lx-document-scan" data-document-scan aria-hidden="true"><Sweep/></span> : null;
}

export function LoadingState({children, className = ""}: {children?: ReactNode; className?: string}) {
  const t = useText();
  return <span className={`lx-busy ${className}`} role="status" aria-live="polite" aria-atomic="true">
    <span className="lx-loading-sheet" aria-hidden="true"><Sweep/></span>
    {children ?? t("Loading…", "正在加载…", "正在載入…", "Cargando…")}
  </span>;
}
