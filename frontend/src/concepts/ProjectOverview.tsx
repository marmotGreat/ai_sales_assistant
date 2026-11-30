import { useEffect, useState, type ReactNode } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, ChevronRight, FileText, Inbox, Mail, Paperclip } from "lucide-react";
import { StepBack } from "./StepBack";
import { usd } from "../lib/model";
import { useDesk } from "./context";
import { attachmentNames, hasIncomingSource, labels, quoteProjectId, useText, type Inquiry, type MailMessage, type ThreadData } from "./model";
import { QuoteAttachment } from "./QuoteAttachment";
import { LoadingState } from "./LoadingState";

type ProjectMail = {
  key: string; direction: "in" | "out"; subject: string; contact: string; stamp: number; body: string;
  files?: string[]; inquiry: string; supplierThread?: string; simulated?:boolean; snapshot?: MailMessage["snapshot"];
};

function MessageRow({message: m, date}: {message: ProjectMail; date: string}) {
  const d = useDesk(), t = useText(), [expanded, setExpanded] = useState(false);
  return <details className="lx-project-message" data-mail-direction={m.direction} onToggle={e => setExpanded(e.currentTarget.open)}>
    <summary>{m.direction === "in" ? <ArrowDownLeft size={16}/> : <ArrowUpRight size={16}/>}
      <span><b>{m.subject}</b><small>{m.direction === "in" ? t("From", "发件人", "寄件人", "De") : t("To", "收件人", "收件人", "Para")} · {m.contact}{m.simulated&&" · "+t("Simulated send","模拟发送记录","模擬寄送紀錄","Envío simulado")}</small></span>
      <time dateTime={new Date(m.stamp).toISOString()}>{date}</time><ChevronRight size={14} className="lx-mail-chevron"/>
    </summary>
    {expanded && <div className="lx-project-message-body">{m.body && <p>{m.body}</p>}
      {!!m.files?.length && <small><Paperclip size={13}/> {m.files.join(" · ")}</small>}
      {m.snapshot && <QuoteAttachment inquiry={m.inquiry} id={m.snapshot.id}/>}
      <button type="button" onClick={() => m.supplierThread ? d.go("suppliers",m.supplierThread) : d.go("review",m.inquiry)}>
        {m.supplierThread ? t("Supplier inquiry","查看供应商询货","查看供應商詢貨","Ver consulta al proveedor") : t("Open inquiry","查看关联询价","查看關聯詢價","Abrir consulta")}<ArrowUpRight size={13}/></button>
    </div>}
  </details>;
}

function Correspondence({kind,messages,loading=false,retry,action}: {
  kind:"customer"|"supplier"; messages:ProjectMail[]; loading?:boolean; retry?:()=>void; action?:ReactNode;
}) {
  const t=useText(), d=useDesk(), [folder,setFolder]=useState<"all"|"in"|"out">("all");
  const visible=messages.filter(m=>folder==="all"||m.direction===folder).sort((a,b)=>b.stamp-a.stamp);
  const folders={all:t("All mail","全部邮件","全部郵件","Todo el correo"),in:t("Received","收到的邮件","收到的郵件","Recibidos"),out:t("Sent","发出的邮件","寄出的郵件","Enviados")};
  return <section className="so-panel" data-project-mail={kind}><header><h2><Mail size={18}/>{kind==="customer"
    ?t("Customer correspondence","客户往来邮件","客戶往來郵件","Correo con clientes")
    :t("Supplier correspondence","供应厂商往来邮件","供應廠商往來郵件","Correo con proveedores")}</h2>{action}</header>
    <div className="lx-segment">{(["all","in","out"] as const).map(key=><button type="button" key={key} aria-pressed={folder===key} className={folder===key?"on":""}
      onClick={()=>setFolder(key)}>{folders[key]}</button>)}</div>
    {loading&&<LoadingState/>}
    {retry&&<p role="alert">{t("Some messages could not be loaded.","部分邮件未能加载。","部分郵件未能載入。","No se pudieron cargar algunos correos.")} <button type="button" onClick={retry}>{t("Retry","重试","重試","Reintentar")}</button></p>}
    {!loading&&!retry&&!visible.length&&<p className="lx-muted">{t("No mail in this view.","暂无相应邮件。","暫無相應郵件。","No hay mensajes en esta vista.")}</p>}
    {visible.map(m=><MessageRow key={m.key} message={m} date={new Date(m.stamp).toLocaleString(d.locale,{dateStyle:"short",timeStyle:"short"})}/>)}
  </section>;
}

export function ProjectOverview() {
  const d = useDesk(), t = useText(), project = d.project;
  const inquiries = d.list.filter(q => q.projectId === project.id);
  const byId = new Map(inquiries.map(q => [q.id, q]));
  const idsKey = JSON.stringify(inquiries.map(q => q.id).sort());
  const [threads, setThreads] = useState<ThreadData[]>([]);
  const [loading, setLoading] = useState(true), [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const ids: string[] = JSON.parse(idsKey);
    async function loadMail() {
      const loaded: ThreadData[] = [];
      let incomplete = false;
      for (let i = 0; i < ids.length && active; i += 4) {
        const batch = await Promise.allSettled(ids.slice(i, i + 4).map(id =>
          d.api<ThreadData>("conversation", undefined, "&inquiry=" + encodeURIComponent(id))));
        for (const result of batch) {
          if (result.status === "fulfilled") loaded.push(result.value);
          else incomplete = true;
        }
      }
      if (active) { setThreads(loaded); setFailed(incomplete); setLoading(false); }
    }
    void loadMail();
    return () => { active = false; };
  }, [d.api, idsKey, d.scenario?.mail?.revision, retry]);

  const customerMail: ProjectMail[] = [], supplierMail: ProjectMail[] = [];
  for (const thread of threads) {
    const root = thread.messages.find(m => m.mid === thread.root);
    for (const m of thread.messages) {
      const q = byId.get(m.inquiry || "");
      if (!q || (m.kind === "original" && !hasIncomingSource(q))) continue;
      const parent = thread.messages.find(item => item.mid === m.parent && item.direction === "in");
      const contact = m.direction === "in" ? m.sender : m.snapshot?.recipient || parent?.sender || root?.sender || q.sender;
      const body = m.kind === "original" && q.docs
        ? q.docs.find(doc => doc.kind === "text" && !doc.name)?.text || "" : m.body;
      customerMail.push({ key: m.mid, direction: m.direction, subject: m.subject, body, stamp: m.stamp,
        contact: q.docs && contact === q.owner ? t("Unspecified", "未填写", "未填寫", "Sin especificar") : contact, inquiry: q.id, snapshot: m.snapshot,
        files: m.kind === "original" ? attachmentNames(q) : m.docs.map(doc => doc.name).filter(Boolean) });
    }
  }
  for (const [key, thread] of Object.entries(d.data.supplierThreads || {})) {
    if (thread.project !== project.id) continue;
    supplierMail.push({ key, direction: "out", subject: thread.subject, contact: thread.to, stamp: thread.sentAt,
      body: thread.body, supplierThread: key, inquiry: thread.inquiry, simulated:thread.delivery!=="smtp" });
    for (const reply of thread.replies) supplierMail.push({ key: key + reply.id, direction: "in", subject: reply.subject,
      contact: reply.sender, stamp: reply.receivedAt, body: reply.body, supplierThread: key, inquiry: thread.inquiry });
  }
  const localQuotes = d.data.quotes.filter(q => quoteProjectId(q, d.workspace.assignments) === project.id);
  const quotes = new Map(localQuotes.map(q => [q.id, { id: q.id, title: q.name, total: q.total,
    sent: !!q.sent, stamp: q.sentAt || q.created, inquiry: q.parent, local: true }]));
  for (const m of customerMail) {
    const snapshot = m.snapshot;
    if (m.direction === "out" && snapshot) {
      const saved = quotes.get(snapshot.id);
      quotes.set(snapshot.id, { id: snapshot.id, title: saved?.title || m.subject, total: snapshot.total,
        sent: true, stamp: m.stamp, inquiry: m.inquiry, local: !!(saved?.local && saved.sent) });
    }
  }
  const canFile = d.list.some(q => !q.projectId);
  const time = (stamp: number) => new Date(stamp).toLocaleString(d.locale, {dateStyle: "short", timeStyle: "short"});

  return <div className="so-page lx-project-overview" data-project-overview={project.id}>
    <StepBack className="lx-back"/>
    <header className="lx-page-head"><div><h1>{project.name}</h1><small>{project.id}</small></div>
      <div className="lx-hstack">{(["tasks", "room", "needs"] as const).map(screen => <button type="button" key={screen}
        onClick={() => screen === "room" ? d.openRoom("setup", project.id) : d.openProject(project.id, screen)}>{t(...labels[screen])}<ArrowRight size={13}/></button>)}</div>
    </header>
    <div className="lx-project-records">
      <div className="lx-project-mailboxes">
        <Correspondence kind="customer" messages={customerMail} loading={loading} retry={failed?()=>setRetry(n=>n+1):undefined}
          action={canFile&&<button type="button" onClick={()=>d.openProject(project.id,"inbox")}><Inbox size={14}/>{t("File incoming mail","归入来信","歸入來信","Archivar correo")}</button>}/>
        <Correspondence kind="supplier" messages={supplierMail}/>
      </div>
      <section className="so-panel" data-project-quotes><header><h2><FileText size={18}/>{t("Quotations", "报价单", "報價單", "Cotizaciones")}</h2><small>{quotes.size}</small></header>
        {!quotes.size && <p className="lx-muted">{t("This project has no saved quotations.", "该项目暂无报价单。", "此專案暫無報價單。", "Este proyecto aún no tiene cotizaciones.")}</p>}
        {[...quotes.values()].sort((a,b) => b.stamp-a.stamp).map(q => <article key={q.id} data-project-quote={q.id}>
          <div><b>{q.id}</b><span>{q.sent ? t("Sent", "已发送", "已寄出", "Enviada") : t("Draft", "草稿", "草稿", "Borrador")}</span></div>
          <p>{q.title}</p><small>{time(q.stamp)} · {usd(q.total)}</small>
          {q.local ? <button type="button" onClick={() => d.openQuote(q.id)}>{t("View quotation","查看报价单","查看報價單","Ver cotización")}<ChevronRight size={14}/></button>
            : <QuoteAttachment inquiry={q.inquiry} id={q.id}/>}
        </article>)}
      </section>
    </div>
  </div>;
}
