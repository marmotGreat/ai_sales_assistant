import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Bot, ChevronDown, Search, UserRound } from "lucide-react";
import { useDesk, type Desk } from "./context";
import { labels, useText, type EventEntry, type Text } from "./model";
import { useStepField } from "./stepHistory";

const kinds = {
  all: ["All", "全部", "全部", "Todas"],
  user: ["User actions", "用户操作", "使用者操作", "Acciones de usuarios"],
  ai: ["AI actions", "AI 操作", "AI 操作", "Acciones de IA"],
} satisfies Record<string, Text>;

const actions: Partial<Record<EventEntry["action"], Text>> = {
  assign: ["Assigned email to project", "将邮件归入项目", "將郵件歸入專案", "Asignó el correo al proyecto"],
  project: ["Created project", "创建项目", "建立專案", "Creó el proyecto"],
  import: ["Imported inquiry documents", "导入询价资料", "匯入詢價資料", "Importó documentos"],
  confirm: ["Edited recognized fields", "修改识别字段", "修改辨識欄位", "Editó los campos identificados"],
  reviewFields: ["Confirmed model and quantity", "确认型号与数量", "確認型號與數量", "Confirmó modelo y cantidad"],
  answer: ["Applied customer's quantity", "采用客户确认的数量", "採用客戶確認的數量", "Aplicó la cantidad confirmada"],
  link: ["Linked a customer reply", "关联客户回信", "關聯客戶回信", "Vinculó una respuesta"],
  message: ["Recorded a message to the customer", "记录发给客户的邮件", "記錄寄給客戶的郵件", "Registró un correo al cliente"],
  draft: ["Saved quotation", "保存报价单", "儲存報價單", "Guardó la cotización"],
  send: ["Sent quotation reply", "发送报价回信", "寄出報價回信", "Envió la respuesta con cotización"],
  emailDraftDiscarded: ["Discarded email draft", "邮件草稿已作废", "郵件草稿已作廢", "Borrador de correo descartado"],
  layout: ["Saved room layout", "保存房间布局", "儲存房間配置", "Guardó el plano"],
  stock: ["Updated price and stock", "修改售价与库存", "修改售價與庫存", "Actualizó precio y existencias"],
  manufacturer: ["Updated product manufacturer", "登记商品厂家", "登記商品廠家", "Actualizó el fabricante"],
  supplierInquiry: ["Simulated supplier email", "模拟发送厂家询货邮件", "模擬寄送廠家詢貨郵件", "Simuló un correo al fabricante"],
  supplierSent: ["Sent supplier inquiry", "发送厂家询货邮件", "寄出廠家詢貨郵件", "Envió la consulta al fabricante"],
  aiClassify: ["Classified email", "判断邮件类型", "判斷郵件類型", "Clasificó el correo"],
  aiExtract: ["Extracted inquiry items", "提取询价商品与数量", "擷取詢價商品與數量", "Extrajo productos y cantidades"],
  aiDraft: ["Drafted supplier inquiry", "起草厂家询货邮件", "草擬廠家詢貨郵件", "Redactó la consulta al fabricante"],
};
const classifications: Record<string,Text> = {
  inquiry: ["Inquiry", "新询价", "新詢價", "Consulta nueva"],
  revision: ["Revised inquiry", "询价修改", "詢價修改", "Consulta revisada"],
  other: ["Other email", "其他邮件", "其他郵件", "Otro correo"],
  review: ["Requires review", "待确认类型", "待確認類型", "Por revisar"],
};
const demoStages = {
  classified: ["Identified an inquiry", "识别为询价邮件", "辨識為詢價郵件", "Identificó una consulta"],
  parsed: ["Read email and attachments", "提取邮件及附件内容", "擷取郵件及附件內容", "Extrajo el contenido del correo y los adjuntos"],
  ready: ["Completed inquiry recognition", "完成需求识别", "完成需求辨識", "Completó la extracción de requisitos"],
} satisfies Record<string,Text>;
type Activity = {id:string; kind:"user"|"ai"; actor:string; title:string; when:number; subject:string; project:string; before:string; after:string};

function activityRows(d:Desk, t:ReturnType<typeof useText>):Activity[] {
  const rows:Activity[]=[];
  const mails=new Map(d.list.map(q=>[q.id,q]));
  const projects=new Map(d.workspace.projects.map(p=>[p.id,p.name]));
  function add(key:string, record:Omit<Activity,"subject"|"project">, subject="") {
    const mail=mails.get(key);
    const project=projects.get(d.workspace.assignments[key] || key);
    rows.push({...record,subject:mail?.subject || subject || (key==="inventory"?t(...labels.catalog):project||key),
      project:project || (mail?t("Unassigned","待归属项目","待歸屬專案","Sin proyecto"):"")});
  }
  const keys=new Set([...Object.keys(d.workspace.history),...Object.keys(d.data.history)]);
  for(const key of keys) {
    const server=d.workspace.history[key]||[];
    // Sending a quote also saves its local snapshot. A single delivery has one log row.
    const local=(d.data.history[key]||[]).filter(e=>e.action!=="send"||!server.some(s=>
      s.action==="send" && Math.abs(s.when-e.when)<2000 && (s.after===e.after || d.scenario?.live)));
    [...server,...local].forEach((e,index)=>{
      const label=actions[e.action];
      if(!label || !Number.isFinite(e.when))return;
      const ai=e.action==="aiClassify"||e.action==="aiExtract"||e.action==="aiDraft";
      let actor=e.actor;
      if(actor==="System") actor=t("System","系统","系統","Sistema");
      if(actor==="Recognition") actor=t("Inquiry recognition","询价识别","詢價辨識","Reconocimiento de consultas");
      if(actor==="Operator" || (d.scenario?.live&&actor==="Alex Morgan"))
        actor=d.scenario?.live?t("Workspace user","工作台用户","工作台使用者","Usuario del espacio"):"Alex Morgan";
      let after=e.after;
      if(e.action==="aiClassify"&&classifications[after])after=t(...classifications[after]);
      if(e.action==="aiExtract")after=e.after+" "+t("items identified","项商品","項商品","productos identificados");
      add(key,{id:key+"-"+e.when+"-"+index,kind:ai?"ai":"user",actor,title:t(...label),when:e.when,
        before:e.action==="aiClassify"?"":e.before,after},e.action==="aiClassify"?e.before:"");
    });
  }
  for(const q of d.list) {
    // Older live emails already carry the classifier's decision and its recorded time.
    if(q.triage?.engine==="deepseek" && q.readStarted && !d.workspace.history[q.id]?.some(e=>e.action==="aiClassify")){
      add(q.id,{id:q.id+"-classification",kind:"ai",actor:"DeepSeek",title:t(...actions.aiClassify!),when:q.readStarted,
        before:"",after:t(...classifications[q.triage.kind])});
    }
    const times=d.scenario?.events[q.id];
    if(!times)continue;
    for(const stage of ["classified","parsed","ready"] as const) {
      const when=times[stage];
      if(when)add(q.id,{id:q.id+"-"+stage,kind:"ai",actor:t("Demo recognition","演示识别","示範辨識","Reconocimiento de demostración"),
        title:t(...demoStages[stage]),when,before:"",after:""});
    }
  }
  return rows.sort((a,b)=>b.when-a.when || a.id.localeCompare(b.id));
}

const timeZone = "America/New_York";
// sv-SE gives the same YYYY-MM-DD calendar keys as the date inputs.
const atlantaDay = new Intl.DateTimeFormat("sv-SE", {timeZone, year:"numeric", month:"2-digit", day:"2-digit"});

export function ActivityLog(){
  const d=useDesk(),t=useText();
  const format=useMemo(()=>({
    date:new Intl.DateTimeFormat(d.locale,{timeZone}),
    time:new Intl.DateTimeFormat(d.locale,{timeZone,hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",timeZoneName:"short"}),
  }),[d.locale]);
  const [filter,setFilter]=useStepField("activityKind","all"),[query,setQuery]=useStepField("activityQuery");
  const previousDay=history.state?.lxDeskFields?.activityDate||"";
  const [from,setFrom]=useStepField("activityFrom",previousDay),[to,setTo]=useStepField("activityTo",previousDay);
  const [draft,setDraft]=useState({from,to,query}),[limit,setLimit]=useState(40);
  const [error,setError]=useState("");
  useEffect(()=>{ void d.refresh().catch(e=>setError(e.message)); },[d.refresh]);
  const rows=activityRows(d,t), search=query.trim().toLowerCase();
  const reversed=!!draft.from && !!draft.to && draft.from>draft.to;
  const filtered=rows.filter(r=>{
    if(from||to){
      const day=atlantaDay.format(r.when);
      if((from&&day<from)||(to&&day>to))return false;
    }
    return (filter==="all"||r.kind===filter) && [r.title,r.actor,r.project,r.subject].join(" ").toLowerCase().includes(search);
  });
  function searchActivity(event:FormEvent) {
    event.preventDefault();
    if(reversed)return;
    setFrom(draft.from);
    setTo(draft.to);
    setQuery(draft.query);
    setLimit(40);
    setError("");
    void d.refresh().catch(e=>setError(e.message));
  }
  function setDates(value:string) {
    setDraft(current=>({...current,from:value,to:value}));
  }
  return <div className="lx-tool-page lx-activity-page">
    <div className="lx-page-head"><h1>{t(...labels.logs)}</h1><small>{t("Atlanta · Eastern Time","亚特兰大 · 美国东部时间","亞特蘭大 · 美國東部時間","Atlanta · hora del este de EE. UU.")}</small></div>
    <form className="lx-activity-search" role="search" aria-label={t("Search activity","检索操作记录","檢索操作紀錄","Buscar actividad")} onSubmit={searchActivity}>
      <div className="lx-activity-dates">
        <label>{t("Start date","开始日期","開始日期","Fecha de inicio")}
          <input type="date" name="from" value={draft.from} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
        <label>{t("End date","结束日期","結束日期","Fecha de fin")}
          <input type="date" name="to" value={draft.to} min={draft.from||undefined} aria-invalid={reversed}
            aria-describedby={reversed?"activity-range-error":undefined} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
      </div>
      <button type="button" onClick={()=>setDates(atlantaDay.format(Date.now()))}>{t("Today","今天","今天","Hoy")}</button>
      <div className="lx-activity-query">
        <label className="lx-search"><input name="query" value={draft.query} onChange={e=>setDraft({...draft,query:e.target.value})}
          aria-label={t("Search activity","搜索操作记录","搜尋操作紀錄","Buscar actividad")} placeholder={t("Action, project or email","操作、项目或邮件","操作、專案或郵件","Acción, proyecto o correo")}/></label>
        <button type="submit" className="lx-dark" disabled={reversed}><Search size={15}/>{t("Search","检索","檢索","Buscar")}</button>
        <button type="button" onClick={()=>setDates("")} disabled={!draft.from&&!draft.to}>{t("Reset","重置","重設","Restablecer")}</button>
      </div>
      {reversed&&<p id="activity-range-error" className="lx-form-error" role="alert">{t("End date must be on or after the start date.","结束日期不能早于开始日期。","結束日期不可早於開始日期。","La fecha de fin debe ser igual o posterior a la de inicio.")}</p>}
    </form>
    <div className="lx-filters">
      <div className="lx-segment">{(["all","user","ai"] as const).map(k=><button key={k} data-activity-filter={k}
      aria-pressed={filter===k} className={filter===k?"on":""} onClick={()=>{setFilter(k);setLimit(40)}}>{t(...kinds[k])}</button>)}</div>
      <small aria-live="polite">{filtered.length} {t("records","条记录","筆紀錄","registros")}</small>
    </div>
    {error&&<p className="lx-form-error" role="alert">{error}</p>}
    {filtered.length>0?<div className="lx-activity-list">
      <div className="lx-activity-head" aria-hidden="true"><span>{t("Time","操作时间","操作時間","Fecha y hora")}</span>
        <span>{t("Performed by","操作人","執行者","Responsable")}</span><span>{t("Action","操作内容","操作內容","Acción")}</span>
        <span>{t("Related project or email","关联项目或邮件","關聯專案或郵件","Proyecto o correo relacionado")}</span></div>
      {filtered.slice(0,limit).map(row=>{
        const date=new Date(row.when);
        return <details key={row.id} data-activity-kind={row.kind} data-activity-time={row.when}>
          <summary><time dateTime={date.toISOString()}>{format.date.format(date)}<small>{format.time.format(date)}</small></time>
            <span className="lx-activity-actor"><span>{row.kind==="ai"?<Bot size={14}/>:<UserRound size={14}/>} {t(...kinds[row.kind])}</span><small>{row.actor}</small></span>
            <b>{row.title}</b><span className="lx-activity-object">{row.project&&row.project!==row.subject&&<small>{row.project}</small>}{row.subject}</span><ChevronDown size={15}/></summary>
          <div className="lx-activity-detail">{row.before&&<div><small>{t("Before","变更前","變更前","Antes")}</small><pre>{row.before}</pre></div>}
            <div><small>{row.after?t("Result","操作结果","操作結果","Resultado"):t("Related email","关联邮件","關聯郵件","Correo relacionado")}</small><pre>{row.after||row.subject}</pre></div></div>
        </details>})}
    </div>:<p className="so-empty">{from||to?t("No matching activity in this date range.","所选日期范围内没有符合条件的操作记录。","所選日期範圍內沒有符合條件的操作紀錄。","No hay actividad que coincida en este intervalo.")
      :t("No matching activity.","暂无符合条件的操作记录。","暫無符合條件的操作紀錄。","No hay actividad que coincida.")}</p>}
    {filtered.length>limit&&<button className="lx-activity-more" onClick={()=>setLimit(n=>n+40)}>{t("Show more","查看更多","顯示更多","Ver más")}</button>}
  </div>;
}
