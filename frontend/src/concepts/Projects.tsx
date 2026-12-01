import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, ClipboardPaste, FilePlus2, FileSpreadsheet, FolderOpen, FolderPlus, Frame, Inbox, Mail, Paperclip, Plus, Search, Upload, X } from "lucide-react";
import { useDesk } from "./context";
import { identifiedInquiryCount, labels, useText } from "./model";
import { Drawing } from "./Shell";
import { Review } from "./Review";
import { fileBytes as asBytes } from "./sources";
import { InboundReplies } from "./MailThread";
import { LiveInbox } from "./LiveInbox";
import { StepBack } from "./StepBack";
import { useStepField } from "./stepHistory";


export function EntryBar({pid}:{pid?:string}){
  const d=useDesk(),t=useText();
  return <div className="lx-entry-bar"><button data-entry="paste" onClick={()=>d.intake("paste",pid)}><ClipboardPaste size={16}/>{t("Paste inquiry","粘贴正文","貼上正文","Pegar consulta")}</button><button data-entry="excel" onClick={()=>d.intake("excel",pid)}><FileSpreadsheet size={16}/>{t("Import Excel","导入 Excel","匯入 Excel","Importar Excel")}</button><button data-entry="mail" onClick={()=>d.go("inbox")}><Inbox size={16}/>{t("Select from mailbox","从邮箱选取","從信箱選取","Elegir del correo")}</button>{!pid&&<button className="lx-new-project" onClick={()=>d.intake("new")}><FolderPlus size={15}/>{t("New project","新建项目","新增專案","Nuevo proyecto")}</button>}</div>
}
export function IntakeDialog({mode,pid,close}:{mode:"paste"|"excel"|"new";pid?:string;close:()=>void}){
  const d=useDesk(),t=useText(),[project,setProject]=useState(pid||""),[name,setName]=useState(""),[subject,setSubject]=useState(""),[body,setBody]=useState(""),[sender,setSender]=useState(""),[files,setFiles]=useState<File[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const title=mode==="new"?t("New project","新建项目","新增專案","Nuevo proyecto"):mode==="excel"?t("Import Excel","导入 Excel","匯入 Excel","Importar Excel"):t("Paste inquiry","粘贴正文","貼上正文","Pegar consulta");
  const form=useRef<HTMLFormElement>(null);
  useEffect(()=>{const prev=document.activeElement as HTMLElement|null;form.current?.querySelector<HTMLElement>("input:not([type=file]),select,textarea")?.focus();const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"&&!busy)close();};document.addEventListener("keydown",escape);return ()=>{document.removeEventListener("keydown",escape);prev?.focus()};},[]); 
  async function save(){setBusy(true);setError("");try{
    let target=project;
    if(mode==="new"||target==="new"){target=(await d.api<{id:string}>("project",{name:name.trim()})).id;setProject(target);}
    if(mode==="new"){await d.refresh();d.openProject(target);close();return;}
    if(files.some(f=>f.size>8_000_000)||files.reduce((n,f)=>n+f.size,0)>17_000_000)throw Error(t("Split large workbooks into smaller files.","请拆分较大的工作簿后导入。","請拆分較大的活頁簿後匯入。","Divide los archivos grandes."));
    const attachments=await Promise.all(files.map(async f=>({name:f.name,bytes:await asBytes(f)})));
    const result=await d.api<{id:string}>("import",{project:target,subject,sender,text:body,files:attachments});
    await d.refresh();d.openProject(target,"project",result.id);close();
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  const projectName=<label>{t("Project name","项目名称","專案名稱","Nombre del proyecto")}<input data-project-name required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>;
  const attachmentBox=<label className="lx-upload"><Upload size={20}/><b>{t("Select Excel files","选择 Excel 文件","選擇 Excel 檔案","Elegir archivos Excel")}</b><small>.xlsx · .xls · .xlsm · .csv</small><input type="file" data-intake-files multiple accept=".xlsx,.xls,.xlsm,.csv" onChange={e=>setFiles(Array.from(e.target.files||[]))}/>{files.map((f,i)=><small key={i}>{f.name}</small>)}</label>;
  const pasteBox=<label>{t("Original message or product list","邮件原文或商品清单","郵件原文或商品清單","Texto original o lista de productos")}<textarea data-intake-text rows={5} maxLength={60000} placeholder={"MET-WTH-2430 × 12\nMET-UBS-118 × 2"} value={body} onChange={e=>setBody(e.target.value)}/></label>;
  return <div className="lx-scrim"><div className="lx-dialog lx-intake-dialog" role="dialog" aria-modal="true" aria-label={title}><div className="lx-section-head"><h2>{title}</h2><button disabled={busy} aria-label="Close" onClick={close}><X size={15}/></button></div><form ref={form} onSubmit={e=>{e.preventDefault();void save();}}>
    {mode==="new"?projectName:<>{pid?<p className="lx-project-chip"><FolderOpen size={15}/>{d.workspace.projects.find(p=>p.id===pid)?.name}</p>:<label>{t("Assign to project","归入项目","歸入專案","Asignar al proyecto")}<select data-project-picker required value={project} onChange={e=>setProject(e.target.value)}><option value="">{t("Select a project…","选择一个项目…","選擇一個專案…","Elige un proyecto…")}</option>{d.workspace.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}<option value="new">＋ {t("New project","新建项目","新增專案","Nuevo proyecto")}</option></select></label>}
    {project==="new"&&projectName}<div className="lx-form-pair"><label>{t("Subject (optional)","主题（选填）","主旨（選填）","Asunto (opcional)")}<input data-intake-subject maxLength={180} value={subject} onChange={e=>setSubject(e.target.value)}/></label><label>{t("Contact (optional)","联系人（选填）","聯絡人（選填）","Contacto (opcional)")}<input maxLength={80} value={sender} onChange={e=>setSender(e.target.value)}/></label></div>
    {mode==="excel"?<>{attachmentBox}{pasteBox}</>:<>{pasteBox}{attachmentBox}</>}</>}
    {error&&<p role="alert" className="lx-form-error">{error}</p>}<button className="lx-dark" data-submit-intake disabled={busy||(mode==="new"?!name.trim():!project||(!body.trim()&&!files.length)||(project==="new"&&!name.trim()))}>{busy?t("Reading…","处理中…","處理中…","Procesando…"):mode==="new"?title:project==="new"?t("Create project and import","创建项目并导入","建立專案並匯入","Crear proyecto e importar"):t("Add to project","加入项目","加入專案","Agregar al proyecto")}<ArrowRight size={15}/></button></form></div></div>
}
export function ProjectsPage(){
  const d=useDesk(),t=useText(),[term,setTerm]=useStepField("projectSearch");
  const searchLabel=t("Find project","搜索项目","搜尋專案","Buscar proyecto");
  const items=d.workspace.projects.filter(p=>(p.name+" "+p.id).toLowerCase().includes(term.trim().toLowerCase()));
  return <div className="lx-tool-page">
    <StepBack className="lx-back"/>
    <div className="lx-page-head"><div><div className="lx-eyebrow"><FolderOpen size={14}/>Alex Morgan</div><h1>{t(...labels.projects)}</h1></div>
      <button className="lx-dark" onClick={()=>d.intake("new")}><Plus size={15}/>{t("New project","新建项目","新增專案","Nuevo proyecto")}</button></div>
    <label className="lx-search"><Search size={15}/><input aria-label={searchLabel} value={term} onChange={e=>setTerm(e.target.value)} placeholder={searchLabel}/></label>
    <div className="lx-directory">{items.map((p,i)=><button key={p.id} data-project-id={p.id} onClick={()=>d.openProject(p.id)}>
      {d.variant==="folio"?<Drawing index={i}/>:<FolderOpen size={20}/>}
      <span><b>{p.name}</b><small>{p.id} · {d.list.filter(q=>q.projectId===p.id).length} {t("inquiries","份询价","份詢價","consultas")}</small></span><ArrowUpRight size={16}/></button>)}</div>
    {!items.length&&<p className="lx-muted">{t("No matching projects.","未找到符合条件的项目。","未找到符合條件的專案。","No se encontraron proyectos.")}</p>}
  </div>
}
export function ProjectPage(){
  const d=useDesk(),t=useText(),p=d.project,qs=d.list.filter(q=>q.projectId===p.id),q=qs.find(q=>q.id===d.current.id)||qs[0];
  return <div className="lx-project-page"><div className="lx-project-head"><div><StepBack className="lx-back"/><h1>{p.name}</h1></div><div className="lx-project-sections"><b>{t("Inquiries","项目询价","專案詢價","Consultas")}</b><button onClick={()=>d.openProject(p.id,"room")}><Frame size={15}/>{t("Room drawing","房间布局","房間配置","Plano")}</button><button onClick={()=>d.openProject(p.id,"quotes")}>{t("Quotations","项目报价","專案報價","Cotizaciones")}</button></div></div>
    <EntryBar pid={p.id}/>{qs.length>0?<><label className="lx-project-picker">{t("Inquiry","当前询价","目前詢價","Consulta")}<select data-inquiry-picker value={q.id} onChange={e=>d.openProject(p.id,"project",e.target.value)}>{qs.map(i=><option key={i.id} value={i.id}>{i.subject} · {i.sender}</option>)}</select></label><Review key={q.id} q={q}/></>:<div className="lx-empty"><FilePlus2 size={30}/><h2>{t("Add the first inquiry","添加第一份询价","新增第一份詢價","Añade la primera consulta")}</h2><p>{t("Paste a message, import an Excel file, or select an incoming email above.","可以粘贴原文、直接导入 Excel，或将已收到的邮件归入这里。","可貼上原文、直接匯入 Excel，或將來信歸入此處。","Pega un mensaje, importa Excel o asigna un correo recibido.")}</p></div>}</div>
}
export function InboxPage(){
  const d=useDesk(),t=useText(),waiting=d.list.filter(q=>!q.projectId);
  const [busy,setBusy]=useState(false),[err,setErr]=useState("");
  const inbox=d.scenario?.inbox;
  async function syncInbox(){
    setBusy(true);setErr("");
    try{await d.api("sync-inbox",{});d.announce(t("Checking for mail…","正在同步收件箱…","正在同步收件匣…","Consultando correo…"))}
    catch(e){setErr((e as Error).message)}finally{setBusy(false)}
  }
  return <div className="lx-tool-page"><div className="lx-page-head"><div><div className="lx-eyebrow"><Mail size={14}/>{inbox?inbox.address:t("Demo mailbox","演示邮箱","示範信箱","Buzón de demostración")}</div><h1>{t("Incoming mail","待归属来信","待歸屬來信","Correo por asignar")}</h1><p>{t("Choose the project for each incoming inquiry.","选择每封询价邮件要归入的项目。","選擇每封詢價郵件的歸屬專案。","Elige un proyecto para cada consulta recibida.")}</p></div>
    {inbox&&!d.scenario?.sharedDemo&&<button disabled={busy||inbox.busy} onClick={()=>void syncInbox()}>{inbox.busy?t("Syncing…","同步中…","同步中…","Sincronizando…"):t("Sync inbox","同步收件箱","同步收件匣","Sincronizar correo")}</button>}</div>
    {inbox&&<><p>{t("Inbox total","收件箱总数","收件匣總數","Total del buzón")} {inbox.total??"—"} · {t("Unread","未读","未讀","Sin leer")} {inbox.unseen??"—"} · {t("Inquiries identified","已识别询价","已辨識詢價","Consultas identificadas")} {identifiedInquiryCount(inbox.counts)} · {t("Awaiting classification","待识别","待辨識","Pendientes")} {inbox.counts.queued??0}</p>
      <small className="lx-muted">{t("Automatic check","自动收件","自動收件","Comprobación automática")} · {inbox.intervalSeconds} {t("sec","秒","秒","s")}{!!inbox.checked&&" · "+t("Last checked","上次检查","上次檢查","Última comprobación")+" "+new Date(inbox.checked).toLocaleTimeString(d.locale,{hour12:false})}</small>
      <LiveInbox/></>}
    {inbox&&(inbox.error||err)&&<p role="alert" className="lx-form-error">{inbox.error||err}</p>}
    <InboundReplies/>
    <div className="lx-incoming"><aside>{waiting.map(m=><button key={m.id} data-incoming-mail={m.id} onClick={()=>d.go("review",m.id)}><Mail size={15}/><span><b>{m.sender}</b><small>{m.subject}</small></span></button>)}</aside>
      {!waiting.length&&<p>{t("No inquiries awaiting assignment.","暂无待归属询价。","暫無待歸屬詢價。","No hay consultas pendientes de asignar.")}</p>}
    </div></div>
}
