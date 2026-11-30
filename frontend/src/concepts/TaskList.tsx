import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Inbox, Paperclip, Search, X } from "lucide-react";
import { useDesk } from "./context";
import { Original } from "./Review";
import { StepBack } from "./StepBack";
import { useStepField } from "./stepHistory";
import { disposition, intakeInquiries, intakeStatus, intakeStatusText, labels, useText, type Inquiry, type Scenario, type SourceFocus } from "./model";
import { sources } from "./sources";

export function receivedAt(q:Inquiry,scenario:Scenario|null){
  if(q.created)return q.created;
  const stage=scenario?.events[q.id]?.received;
  if(stage)return stage;
  const base=scenario?.start||Date.now(),date=new Date(base),[h,m]=q.time.split(":").map(Number);
  date.setHours(h,m,0,0);
  if(date.getTime()>base)date.setDate(date.getDate()-1);
  return date.getTime();
}
function FilePreview({q,onClose,onProcess}:{q:Inquiry;onClose:()=>void;onProcess:(focus:SourceFocus)=>void}){
  const d=useDesk(),t=useText(),ref=useRef<HTMLDialogElement>(null),docs=sources(q);
  const books=docs.map((doc,i)=>({doc,i})).filter(x=>x.doc.kind==="workbook");
  const [tab,setTab]=useState(books[0]?.i??0),[sheet,setSheet]=useState(0);
  useEffect(()=>{const el=ref.current;el?.showModal();return ()=>el?.close()},[]);
  return <dialog className="so-file-dialog" ref={ref} aria-label={t("Attachment preview","附件预览","附件預覽","Vista previa del adjunto")} onCancel={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
    <div><header><div><small>{q.sender}</small><h2>{q.subject}</h2></div><button aria-label={t("Close","关闭","關閉","Cerrar")} onClick={onClose}><X size={18}/></button></header>
    <div className="lx-source-tabs" role="tablist">{books.map(({doc,i})=><button key={i} role="tab" aria-selected={tab===i} onClick={()=>{setTab(i);setSheet(0)}}><Paperclip size={15}/>{doc.name}</button>)}</div>
    <Original q={q} scanning={disposition(q,d.scenario,d.data)==="processing"} focus={{tab,sheet,anchor:""}} onSheet={setSheet}/>
    <footer><button className="lx-dark" data-process-file onClick={()=>onProcess({tab,sheet,anchor:""})}>{t("Edit recognition results","编辑识别结果","編輯辨識結果","Editar los resultados")}<ArrowUpRight size={15}/></button></footer></div>
  </dialog>
}
function InquiryTable({items}:{items:Inquiry[]}){
  const d=useDesk(),t=useText(),[file,setFile]=useState<Inquiry|null>(null);
  function open(mail:Inquiry, focus?:SourceFocus) {
    setFile(null);
    d.go("review",mail.id,focus);
  }
  return <><div className="so-table-scroll"><table className="so-task-table"><thead><tr>
    <th>{t("Sender","发件人","寄件人","Remitente")}</th><th>{t("Subject","邮件主题","郵件主旨","Asunto")}</th>
    <th>{t("Received","收到时间","收件時間","Recibido")}</th><th>{t("Attachments","附件","附件","Adjuntos")}</th>
    <th>{t("Current status","当前状态","目前狀態","Estado actual")}</th><th>{t("Project","所属项目","所屬專案","Proyecto")}</th>
    <th scope="col">{t("Actions","操作","操作","Acciones")}</th></tr></thead>
    <tbody>{items.map(q=>{const date=new Date(receivedAt(q,d.scenario)),files=q.attachments,state=intakeStatus(q,d.data,d.scenario);
      const quote=state==="processed"?d.data.quotes.find(item=>item.parent===q.id):undefined;
      return <tr key={q.id} data-task={q.id} onClick={()=>open(q)}>
        <td><span className="so-sender"><i>{q.sender.slice(0,1)}</i><b>{q.sender}</b></span></td>
        <td><button className="so-subject" onClick={e=>{e.stopPropagation();open(q)}}>{q.subject}</button></td>
        <td><time dateTime={date.toISOString()}>{date.toLocaleDateString(d.locale,{year:"numeric",month:"short",day:"numeric"})}<small>{date.toLocaleTimeString(d.locale,{hour:"2-digit",minute:"2-digit",hour12:false})}</small></time></td>
        <td>{files?<button className="so-attachment" data-task-files={q.id} onClick={e=>{e.stopPropagation();
          if(q.projectId)setFile(q);
          else open(q,{tab:Math.max(0,sources(q).findIndex(doc=>doc.kind==="workbook")),sheet:0,anchor:""});
        }}><Paperclip size={15}/>{files} {t("files","份","份","archivos")}</button>:<span className="so-muted">0</span>}</td>
        <td><span className={"lx-status status-"+state}><i/>{t(...intakeStatusText[state])}</span></td>
        <td data-mail-project={q.projectId||""}>{q.projectId?q.project:<span className="so-unassigned">{t("Unassigned","待归属项目","待歸屬專案","Sin proyecto")}</span>}</td>
        <td className="so-task-actions">{quote?<button type="button" className="so-subject" data-view-quotation={quote.id} onClick={e=>{e.stopPropagation();d.openQuote(quote.id)}}>
            {t("View quotation","查看报价单","查看報價單","Ver cotización")}<ArrowUpRight size={13}/>
          </button>:<span className="so-muted">—</span>}</td></tr>})}</tbody></table></div>
    {!items.length&&<div className="so-empty"><Inbox size={23}/><p>{t("No inquiries match this list.","此列表暂无符合条件的询价。","此清單尚無符合條件的詢價。","No hay consultas que coincidan.")}</p></div>}
    {file&&<FilePreview q={file} onClose={()=>setFile(null)} onProcess={focus=>open(file,focus)}/>}</>
}
const filters=["pending","processed"] as const;
export function TaskList({initial,projectFilter}:{initial:string;projectFilter:string}){
  const d=useDesk(),t=useText(),[query,setQuery]=useStepField("inquirySearch");
  const filter=initial==="processed"||initial==="draft"||initial==="sent"?"processed":"pending";
  const search=query.trim().toLowerCase();
  const rows=intakeInquiries(d.list,filter,d.data,d.scenario)
    .filter(q=>(!projectFilter||(q.projectId||"unassigned")===projectFilter)&&[q.sender,q.subject].join(" ").toLowerCase().includes(search))
    .sort((a,b)=>receivedAt(b,d.scenario)-receivedAt(a,d.scenario));
  return <div className="so-page so-tasks"><StepBack className="lx-back"/>
    <div className="so-title"><h1>{t(...labels.tasks)}</h1>{d.scenario?.inbox&&<button onClick={()=>d.go("inbox")}><Inbox size={15}/>{t("Synced messages","已同步来信","已同步來信","Correo sincronizado")}</button>}</div>
    <div className="so-task-controls"><div className="lx-segment">{filters.map(s=><button key={s} aria-pressed={filter===s} className={filter===s?"on":""} onClick={()=>d.openProject(projectFilter,"tasks",s)}>{t(...intakeStatusText[s])}</button>)}</div>
    <select data-task-project-filter aria-label={t("Filter by project","筛选所属项目","篩選所屬專案","Filtrar por proyecto")} value={projectFilter} onChange={e=>d.openProject(e.target.value,"tasks",filter)}>
      <option value="">{t("All projects","全部项目","全部專案","Todos los proyectos")}</option>
      <option value="unassigned">{t("Unassigned","待归属项目","待歸屬專案","Sin proyecto")}</option>
      {d.workspace.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
    <label className="lx-search"><Search size={15}/><input aria-label={t("Search inquiries","搜索询价","搜尋詢價","Buscar consultas")} placeholder={t("Sender or subject","发件人或主题","寄件人或主旨","Remitente o asunto")} value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
    <div className="lx-small-head"><span>{rows.length} {t("inquiries","份询价","份詢價","consultas")}</span></div>
    <InquiryTable items={rows}/></div>
}
