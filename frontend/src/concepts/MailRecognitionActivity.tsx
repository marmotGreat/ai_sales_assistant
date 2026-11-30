import { Activity, CheckCheck, ChevronDown, LoaderCircle, Mail } from "lucide-react";
import { useEffect, useState, type RefObject } from "react";
import { useDesk } from "./context";
import { stageText, useText, type Inquiry, type Scenario, type WorkspaceData } from "./model";
import type { InboxMessage, InboxPage } from "./LiveInbox";

export function groupRecognition(list: Inquiry[], scenario: Scenario | null, history: WorkspaceData["history"]) {
  const processing: Inquiry[] = [], classified: Inquiry[] = [], complete: Inquiry[] = [];
  if (!scenario) return {processing, classified, complete};
  for (const q of list) {
    if (q.floorPlan) continue;
    const stage = scenario.stages[q.id];
    const seeded = !scenario.live && !q.docs;
    const fromMailbox = q.id.startsWith("U-M") || q.id.startsWith("U-E");
    if (!seeded && !fromMailbox && !q.docs?.some(doc => doc.kind === "text" && !doc.name)) continue;
    const extracted = history[q.id]?.some(event => event.action === "aiExtract");
    if (stage === "ready" || extracted || (seeded && !stage)) complete.push(q);
    else if (scenario.live && q.triage) classified.push(q);
    else if (stage || q.readStarted || q.id.startsWith("U-M")) processing.push(q);
  }
  return {processing, classified, complete};
}

// Closed non-inquiries have no project record. Read their mailbox metadata on demand.
function ClassifiedMail({total}:{total:number}) {
  const {api} = useDesk(), t = useText();
  const [mails, setMails] = useState<InboxMessage[]>([]);
  const [before, setBefore] = useState(0), [next, setNext] = useState(0);
  const [loading, setLoading] = useState(true), [error, setError] = useState(false), [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(0), [original, setOriginal] = useState("");
  const [originalFailed, setOriginalFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(false);
    api<InboxPage>("mailbox-messages", undefined, before ? "&before=" + before : "").then(page => {
      if (!active) return;
      const matches = page.messages.filter(mail => mail.state === "other");
      setMails(previous => [...previous, ...matches.filter(mail => !previous.some(previousMail => previousMail.id === mail.id))]);
      setNext(page.more ? page.messages.at(-1)?.id || 0 : 0);
    }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, before, retry]);
  useEffect(() => {
    let active = true;
    setOriginal(""); setOriginalFailed(false);
    if (selected) api<{body:string}>("mailbox-message", undefined, "&id=" + selected)
      .then(mail => { if (active) setOriginal(mail.body || "—"); })
      .catch(() => { if (active) setOriginalFailed(true); });
    return () => { active = false; };
  }, [api, selected]);
  const loadingText = t("Loading…","加载中…","載入中…","Cargando…");
  return <>
    {mails.map(mail => <div key={mail.id}>
      <button type="button" className="lx-recognition-mail" aria-expanded={selected === mail.id} onClick={() => setSelected(selected === mail.id ? 0 : mail.id)}>
        <Mail size={14}/><span><b>{mail.subject || t("No subject","无主题","無主旨","Sin asunto")}</b><small>{mail.sender}</small></span>
      </button>
      {selected === mail.id && <p className="lx-recognition-original">{originalFailed ? t("Couldn’t load the email.","邮件原文加载失败。","郵件原文載入失敗。","No se pudo cargar el correo.") : original || loadingText}</p>}
    </div>)}
    {loading && <p role="status">{loadingText}</p>}
    {error && <button type="button" onClick={() => setRetry(value => value + 1)}>{t("Retry loading emails","重试加载邮件","重試載入郵件","Reintentar la carga")}</button>}
    {!error && !loading && next > 0 && mails.length < total && <button type="button" onClick={() => setBefore(next)}>{t("Show more emails","查看更多邮件","檢視更多郵件","Ver más correos")}</button>}
  </>;
}

export function MailRecognitionActivity({groups, processingRef}:{groups: ReturnType<typeof groupRecognition>; processingRef: RefObject<HTMLDetailsElement>}) {
  const {scenario, go} = useDesk(), t = useText();
  const [showComplete, setShowComplete] = useState(false);
  const other = scenario?.inbox?.counts.other || 0;
  const finished = groups.complete.length + other;
  return <aside className="lx-home-aside lx-recognition" aria-labelledby="background-activity">
    <div className="lx-section-head"><h2 id="background-activity">{t("Background activity","后台动态","背景動態","Actividad en segundo plano")}</h2><Activity size={17}/></div>
    {(["processing","classified","complete"] as const).map(group => {
      const running = group === "processing", complete = group === "complete", rows = groups[group], count = complete ? finished : rows.length;
      if (group === "classified" && !count) return null;
      const title = running ? t("AI recognition in progress","正在 AI 识别","正在 AI 辨識","IA en curso") : complete ? t("Recognition complete","已完成全部识别","已完成全部辨識","Identificación completa")
        : t("Classified · awaiting item review","已分类 · 待核对商品","已分類 · 待核對商品","Clasificados · pendientes de revisión");
      const unit = t(count === 1 ? "email" : "emails","封","封",count === 1 ? "correo" : "correos");
      return <details key={group} className="lx-recognition-group" data-ai-group={group} ref={running ? processingRef : undefined}
        open={!complete || showComplete} onToggle={!complete ? undefined : event => setShowComplete(event.currentTarget.open)}>
        <summary><span className="lx-recognition-icon">{running ? <LoaderCircle size={17} className={count ? "is-running" : ""}/> : <CheckCheck size={18}/>}</span>
          <strong>{title}</strong><span className="lx-recognition-count" aria-live="polite" aria-atomic="true"><b data-ai-count>{count}</b> {unit}</span><ChevronDown size={14}/></summary>
        <div className="lx-recognition-list">
          {rows.map(q => {
            const stage = scenario?.stages[q.id];
            const detail = running ? stage ? t(...stageText[stage]) : q.triage ? t("Awaiting item extraction","等待提取商品明细","等待擷取商品明細","Extracción pendiente") : t("Awaiting recognition","等待识别","等待辨識","En espera") : "";
            return <button key={q.id} type="button" className="lx-recognition-mail" data-mail-id={q.id} onClick={() => go("review",q.id)}>
              <Mail size={14}/><span><b>{q.subject}</b><small>{q.sender}{detail && " · " + detail}</small></span>
            </button>;
          })}
          {complete && showComplete && other > 0 && <ClassifiedMail key={other} total={other}/>}
          {!count && <p>{running ? t("No emails are being classified.","当前没有待分类邮件。","目前沒有待分類郵件。","No hay correos en clasificación.") :
            t("No completed emails yet.","暂无已完成识别的邮件。","暫無已完成辨識的郵件。","Aún no hay correos procesados.")}</p>}
        </div>
      </details>;
    })}
  </aside>;
}
