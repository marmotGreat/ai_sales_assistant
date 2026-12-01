import { ArrowUpRight, Check, ChevronRight, CircleDashed, FileText, Frame, Inbox, Mail, Paperclip, Search } from "lucide-react";
import { useRef, useState } from "react";
import { groupRecognition, MailRecognitionActivity } from "./MailRecognitionActivity";
import { useDesk } from "./context";
import { disposition, hasIncomingSource, intakeInquiries, intakeStatus, intakeStatusText, labels, presetIndex, statusText, useText, type Inquiry, type Status } from "./model";
import { Board } from "../components/Planner";
import { Drawing } from "./Shell";

export function StatusMark({value}:{value:Status}){const t=useText();return <span className={"lx-status status-"+value}><i/>{t(...statusText[value])}</span>}
type HomeMetric = "pending" | "processed" | "processing" | "unassigned";
const metricIcons={pending:Inbox,processed:Check,processing:CircleDashed,unassigned:Mail};
export function Home(){
  const d=useDesk(),t=useText(),[query,setQuery]=useState("");
  const processingRef=useRef<HTMLDetailsElement>(null);
  const groups=groupRecognition(d.list,d.scenario,d.workspace.history);
  const by=(s:Status|"processed")=>{
    if(d.variant==="queue"){
      if(s==="processing")return groups.processing;
      if(s==="pending"||s==="processed")return intakeInquiries(d.list,s,d.data,d.scenario);
    }
    return d.list.filter(q=>disposition(q,d.scenario,d.data)===s);
  };
  function open(s:HomeMetric){
    if(d.variant==="queue"&&s==="processing"&&processingRef.current){
      processingRef.current.open=true;
      processingRef.current.querySelector("summary")?.focus();
      return;
    }
    if(d.variant==="queue"&&(s==="pending"||s==="processed")){d.go("tasks",s);return;}
    if(s==="unassigned"){d.openProject("unassigned","tasks","pending");return;}
    const first=by(s)[0];if(first)d.go("review",first.id);
  }
  const head=d.variant==="queue"?t(...labels.home):d.variant==="folio"?t("Project folio","项目案卷","專案案卷","Carpeta de proyectos"):t("Operations board","业务流程看板","業務流程看板","Tablero de operaciones");
  const inbox=d.list.filter(hasIncomingSource);
  const metrics:HomeMetric[]=d.variant==="queue"?["pending","processed","processing","unassigned"]:["pending","processing","unassigned"];
  const meters=<div className="lx-meters lx-three-meters">{metrics.map(s=>{
    const Icon=metricIcons[s], count=by(s).length;
    const label=s==="processed"?t("Completed","已完成","已完成","Completadas"):t(...statusText[s]);
    return <button key={s} type="button" disabled={!d.scenario||((s==="processing"||d.variant!=="queue")&&!count)}
      data-metric={s} className={"lx-meter meter-"+s} onClick={()=>open(s)}>
      <div className="lx-meter-label"><Icon size={17}/><span>{label}</span></div>
      <div className="lx-meter-value"><b>{d.scenario?count:"–"}</b><span><ArrowUpRight size={21}/></span></div>
    </button>;
  })}</div>;
  function row(q:Inquiry,i:number){
    const state=intakeStatus(q,d.data,d.scenario);
    return <button key={q.id} className="lx-mail-row" data-inbox-inquiry={q.id} data-intake-status={state} onClick={()=>d.go("review",q.id)}>
      <span className={"lx-monogram tone-"+i%4}>{q.initials}</span>
      <span className="lx-row-text"><b>{q.project||q.subject||q.sender}</b><small>{q.project?q.subject:q.sender}</small></span>
      <span className="lx-row-file">{q.attachments>0&&<><Paperclip size={13}/>{q.attachments}</>}</span>
      <span className={"lx-status status-"+state}><i/>{t(...intakeStatusText[state])}</span>
      <time dateTime={q.created?new Date(q.created).toISOString():undefined}>{q.time}</time><ChevronRight size={15}/></button>;
  }
  return <div className={"lx-home home-"+d.variant}>
    <div className="lx-page-head"><div>{!d.scenario?.live&&<div className="lx-eyebrow"><span className="lx-line"/>{d.variant==="queue"?t("Demo workspace","演示工作台","示範工作台","Espacio de demostración"):d.variant==="folio"?"PROJECT ARCHIVE":"WORKFLOW CONTROL"}</div>}<h1>{head}</h1><p>{d.variant==="queue"?t("Your inquiries, original sources and quotations in one place.","从待处理的询价开始，逐项核对原文、商品和报价。","從待處理的詢價開始，逐項核對原文、商品與報價。","Revisa tus consultas, sus fuentes y las cotizaciones."):d.variant==="folio"?t("Correspondence, drawings and quotations, filed by client.","按客户整理往来邮件、空间图纸与报价。","依客戶整理往來郵件、空間圖紙與報價。","Correspondencia, planos y cotizaciones por cliente."):t("Follow every inquiry from receipt to the customer reply.","查看询价从收件到回信的进展，找到等待人工处理的环节。","查看詢價從收件到回信的進展，找出等待人工處理的環節。","Sigue cada consulta desde su recepción hasta la respuesta.")}</p></div>
    </div>
    {meters}
    {d.variant==="queue"&&<div className="lx-home-columns"><section><div className="lx-section-head">
      <h2>{t("Inquiry inbox","询价收件箱","詢價收件匣","Bandeja de consultas")}</h2>
    </div><div className="lx-mail-list">{inbox.map(row)}{!inbox.length&&<p className="lx-muted">{t("No matching inquiries.","没有匹配的询价。","沒有符合的詢價。","Sin coincidencias.")}</p>}</div></section><MailRecognitionActivity groups={groups} processingRef={processingRef}/></div>}
    {d.variant==="folio"&&<section><div className="lx-section-head"><h2>{t("Client projects","客户项目","客戶專案","Proyectos de clientes")}</h2><label className="lx-search"><Search size={14}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Find project","搜索项目","搜尋專案","Buscar proyecto")}/></label></div><div className="lx-project-grid">{d.workspace.projects.filter(p=>p.name.toLowerCase().includes(query.toLowerCase())).map(p=>{const i=presetIndex(p.id),saved=d.data.layouts.find(l=>l.projectId===p.id),count=d.list.filter(q=>q.projectId===p.id).length;return <article key={p.id}><button className="lx-project-cover" aria-label={p.name} onClick={()=>d.openProject(p.id)}><span className="lx-cover-id">{p.id}</span><>{saved?<Board room={saved.room} items={saved.items} c={d.catalog}/>:i>=0?<Drawing index={i} detail furnished={false}/>:<Frame size={30}/>}</><span className="lx-cover-caption">{saved?saved.room.width/12+" × "+saved.room.depth/12+" ft":i>=0?["20 × 30","30 × 40","40 × 50"][i]+" ft":t("No saved layout","尚无布局","尚無配置","Sin plano guardado")}</span></button><button className="lx-project-name" onClick={()=>d.openProject(p.id)}><div><h3>{p.name}</h3><small>{count} {t("inquiries","份询价","份詢價","consultas")}</small></div><ArrowUpRight size={18}/></button><div className="lx-project-foot"><small>Alex Morgan</small><button onClick={()=>d.openProject(p.id,"room")}><Frame size={14}/>{t("Plan","图纸","圖紙","Plano")}</button></div></article>})}</div></section>}
    {d.variant==="flow"&&<section><div className="lx-section-head"><h2>{t("Inquiry pipeline","询价处理流程","詢價處理流程","Flujo de consultas")}</h2><span className="lx-sync"><span/>{d.scenario?.inbox?t("Background sync","后台收件","背景收件","Sincronización")+" · "+d.scenario.inbox.intervalSeconds+" "+t("sec","秒","秒","s"):t("Demo data","演示数据","示範資料","Datos de demostración")}</span></div><div className="lx-kanban">{(["processing","pending","draft","sent"] as Status[]).map((s,i)=><div className={"lx-lane lane-"+s} key={s}><h3><span className="lx-lane-mark">{[<CircleDashed key="0" size={15}/>,<Inbox key="1" size={15}/>,<FileText key="2" size={15}/>,<Check key="3" size={15}/>][i]}</span>{t(...statusText[s])}<small>{by(s).length}</small></h3>{by(s).map(q=><button className="lx-ticket" key={q.id} onClick={()=>d.go("review",q.id)}><span className="lx-ticket-id">{q.id}<ArrowUpRight size={12}/></span><b>{q.project}</b><small>{q.subject}</small><span className="lx-ticket-foot">{q.initials}<time>{q.time}</time></span></button>)}</div>)}</div></section>}
  </div>
}
