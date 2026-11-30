import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowRight, ArrowUpRight, BarChart3, CheckCheck, Clock3, FolderOpen, Layers3, X } from "lucide-react";
import { useDesk } from "./context";
import { disposition, intakeInquiries, labels, statusText, useText, type SourceFocus, type Stage } from "./model";
import { demands, sources } from "./sources";
import { DashboardShortages } from "./ShortagesPage";

type FieldReview={inquiry:string;item:string;field:"sku"|"qty";proposed:string|number|null;confirmed:string|number;stamp:number;anchor:SourceFocus};
type Lookup={id:string;project:string;inquiry:string;created:number;total:number;done:number;finish:number|null;exceptions:number};
type MailTiming={id:number;inquiry:string;subject:string;state:string;received:number;processed:number|null;queuedAt?:number|null;started?:number|null;durationMs?:number|null;modelMs?:number|null;itemCount?:number|null};
type Metrics={reviews:FieldReview[];checks:Lookup[];inbound?:MailTiming[]};
type Entry={id:string;title:string;detail:string;inquiry?:string;project?:string;quote?:string;anchor?:SourceFocus;inbox?:boolean};
type Drill={title:string;entries:Entry[]};
type Timing={entry:Entry;ms:number};
const blank:Metrics={reviews:[],checks:[]};
function quantile(values:number[],fraction:number){
  if(!values.length)return null;
  const times=[...values].sort((a,b)=>a-b),position=(times.length-1)*fraction,lo=Math.floor(position);
  return times[lo]+(times[Math.ceil(position)]-times[lo])*(position-lo);
}
function midnight(date:Date,delta=0){return new Date(date.getFullYear(),date.getMonth(),date.getDate()+delta).getTime()}

export function Dashboard(){
  const d=useDesk(),t=useText(),[days,setDays]=useState(7),[records,setRecords]=useState<Metrics>(blank),[loaded,setLoaded]=useState(false),[err,setErr]=useState(""),[retry,setRetry]=useState(0);
  const [detail,show]=useState<Drill|null>(null),dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{let live=true,timer:number;async function refresh(){try{const result=await d.api<Metrics>("metrics");if(live){setRecords(result);setLoaded(true);setErr("")}}catch(e){if(live)setErr((e as Error).message)}if(live)timer=window.setTimeout(refresh,4500)}
    void refresh();return ()=>{live=false;clearTimeout(timer)}},[d.api,retry]);
  useEffect(()=>{if(detail){if(!dialog.current?.open)dialog.current?.showModal()}else dialog.current?.close()},[detail]);
  const now=new Date(),from=midnight(now,1-days),until=midnight(now,1);
  const inWindow=(stamp?:number|null):stamp is number=>stamp!=null&&stamp>=from&&stamp<until;
  const pct=(n:number,total:number)=>total?new Intl.NumberFormat(d.locale,{style:"percent",maximumFractionDigits:1}).format(n/total):"—";
  const count=(n:number)=>new Intl.NumberFormat(d.locale).format(n),date=(stamp:number)=>new Date(stamp).toLocaleString(d.locale,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
  const duration=(ms:number|null)=>ms==null?"—":ms<1000?Math.round(ms)+" ms":ms<60000?Number((ms/1000).toFixed(1))+" "+t("sec","秒","秒","s"):ms<3600000?Number((ms/60000).toFixed(1))+" "+t("min","分钟","分鐘","min"):Number((ms/3600000).toFixed(1))+" "+t("h","小时","小時","h");
  const inquiryMap=new Map(d.list.map(q=>[q.id,q]));
  function inquiryEntry(id:string,note?:string):Entry{const q=inquiryMap.get(id);return {id,title:q?.project||id,detail:[q?.subject,note].filter(Boolean).join(" · "),inquiry:id}}
  function open(e:Entry){show(null);if(e.quote)d.openQuote(e.quote);else if(e.inquiry&&(e.inbox||inquiryMap.has(e.inquiry)))d.go("review",e.inquiry,e.anchor);else if(e.project)d.openProject(e.project);else if(e.inbox)d.go("inbox");else d.go("logs",e.inquiry)}
  const projectRows=d.workspace.projects.map(p=>({id:p.id,title:p.name,detail:p.id,project:p.id}));
  const processingKey=Object.entries(d.scenario?.stages||{}).filter(([,s])=>s!=="ready").map(([id])=>id).sort().join("|");
  const reviewable=useMemo(()=>d.list.filter(q=>q.projectId&&!processingKey.split("|").includes(q.id)&&demands(sources(q),d.workspace.edits[q.id]||{},d.catalog).length>0).map(q=>q.id),[d.workspace,d.catalog,processingKey]);
  const reviewedIds=new Set(records.reviews.map(r=>r.inquiry));
  const covered=reviewable.filter(id=>reviewedIds.has(id)),unreviewed=reviewable.filter(id=>!reviewedIds.has(id));
  const newly=d.workspace.projects.filter(p=>!/^P-24\d\d$/.test(p.id)&&inWindow(p.created)).length;
  const stageRows=Object.entries(d.scenario?.events||{}).filter(([id])=>inquiryMap.has(id));
  const stage=(s:Stage)=>stageRows.flatMap(([id,e])=>{
    const stamp=e[s];
    return inWindow(stamp)?[{...inquiryEntry(id,date(stamp)),stamp}]:[];
  });
  function mailEntry(m:MailTiming,stamp=m.processed??m.received) {
    return {id:String(m.id),title:m.subject||"—",detail:date(stamp),stamp,
      inquiry:inquiryMap.has(m.inquiry)||["queued","extracted","inquiry","revision","review"].includes(m.state)?m.inquiry:undefined,inbox:true};
  }
  const inbound=records.inbound??[];
  const recentMail=inbound.filter(m=>inWindow(m.processed)&&m.state!=="queued"&&
    (m.state==="extracted"||m.durationMs!=null||m.itemCount!=null));
  const ready=d.scenario?.live?recentMail.map(m=>mailEntry(m)):stage("ready");
  const received=d.scenario?.live?inbound.filter(m=>inWindow(m.received)).map(m=>mailEntry(m,m.received)):stage("received");
  const parsed=d.workspace.imported.filter(q=>!q.floorPlan&&!q.triage&&!q.id.startsWith("U-M")&&inWindow(q.created));
  const reviews=records.reviews.filter(r=>inWindow(r.stamp)),scored=reviews.filter(r=>r.proposed!==null),correct=scored.filter(r=>r.proposed===r.confirmed);
  const unchanged=t("Accepted as extracted","原值正确","原值正確","Aceptado sin cambios"),corrected=t("Corrected","已纠正","已更正","Corregido"),supplied=t("Entered by operator","人工补全","人工補全","Completado manualmente");
  function reviewEntry(r:FieldReview):Entry {
    const raw=r.proposed==null?supplied:r.proposed===r.confirmed?unchanged:corrected;
    return {...inquiryEntry(r.inquiry),id:r.inquiry+r.item+r.field,title:r.item+" · "+(r.field==="qty"?t("Quantity","数量","數量","Cantidad"):"SKU"),
      detail:[inquiryMap.get(r.inquiry)?.project,raw,String(r.proposed??"—")+" → "+String(r.confirmed)].join(" · "),anchor:r.anchor};
  }
  const complete=records.checks.filter(c=>c.done===c.total&&inWindow(c.finish));
  function checkEntry(c:Lookup):Entry{return {...inquiryEntry(c.inquiry),id:c.id,project:c.project,detail:date(c.finish||c.created)+" · "+c.done+"/"+c.total+" "+t("rows","行","列","filas")}}
  const quotes=d.data.quotes.filter(q=>inWindow(q.created));
  const historySent=d.data.quotes.filter(q=>q.sent&&inWindow(q.sentAt||d.data.history[q.parent]?.find(e=>e.action==="send"&&e.before.startsWith(q.id))?.when));
  const quoteEntries=(qs:typeof quotes)=>qs.map(q=>({id:q.id,title:q.name,detail:q.id+" · "+date(q.created),quote:q.id,stamp:q.created}));
  const pending=d.list.filter(q=>disposition(q,d.scenario,d.data)==="pending"),processing=d.list.filter(q=>disposition(q,d.scenario,d.data)==="processing"),unassigned=d.list.filter(q=>disposition(q,d.scenario,d.data)==="unassigned");
  const mailTitle=t("AI email completions","AI 邮件识别完成","AI 郵件辨識完成","Correos procesados por IA"),accuracyTitle=t("Field accuracy","字段首次准确率","欄位首次準確率","Precisión inicial de campos");
  const aiTimes:Timing[]=recentMail.flatMap(m=>m.durationMs==null?[]:[{entry:mailEntry(m),ms:m.durationMs}]);
  const waitTimes:Timing[]=recentMail.flatMap(m=>m.started!=null&&m.started>=m.received?[{entry:mailEntry(m),ms:m.started-m.received}]:[]);
  const modelTimes:Timing[]=recentMail.flatMap(m=>m.modelMs!=null&&m.modelMs>0?[{entry:mailEntry(m),ms:m.modelMs}]:[]);
  const lookupTimes:Timing[]=complete.map(c=>({entry:checkEntry(c),ms:c.finish!-c.created}));
  const importTimes:Timing[]=parsed.flatMap(q=>q.created!=null&&q.readStarted!=null?[{entry:inquiryEntry(q.id),ms:q.created-q.readStarted}]:[]);
  const turnaround:Timing[]=[];
  for(const q of d.list){const start=q.created||d.scenario?.events[q.id]?.received;if(start==null)continue;
    const first=d.data.quotes.filter(x=>x.parent===q.id&&x.created>=start).sort((a,b)=>a.created-b.created)[0];
    if(first&&inWindow(first.created))turnaround.push({entry:inquiryEntry(q.id),ms:first.created-start});}
  const timingEntries=(series:Timing[])=>series.map(r=>({...r.entry,detail:r.entry.detail+" · "+duration(r.ms)}));
  const projectTitle=t("Projects","项目总数","專案總數","Proyectos"),speedTitle=t("Intake to first quote","询价到首份报价","詢價至首次報價","Consulta a primera cotización");
  const section=(title:string,entries:Entry[])=>show({title,entries});
  function metric(id:string,title:string,value:string,caption:string,icon:React.ReactNode,entries:Entry[]){
    return <button className="lx-metric" data-metric={id} onClick={()=>section(title,entries)}><span>{icon}{title}<ArrowUpRight size={13}/></span><strong>{value}</strong><small>{caption}</small></button>;
  }
  const samples=t("samples","个样本","個樣本","muestras"),local=t("Local","本地","本機","Local"),demo=t("Demo","演示","示範","Demo"),batch=t("Inventory checks completed","已完成库存核验","已完成庫存核驗","Consultas de stock terminadas");
  const inboxLabel=d.scenario?.live?t("Connected inbox","已接入邮箱","已連接信箱","Buzón conectado"):t("Demo inbox","演示收件","示範收件","Buzón demo");
  const mailLoading=!!d.scenario?.live&&!loaded;
  const mailCount=(total:number)=>mailLoading?"…":count(total);
  const emailWork={title:mailTitle,type:d.scenario?.live?t("Background","后台","背景","En segundo plano"):demo,rows:ready};
  const quoteWork={title:t("Quotes prepared","已生成报价","已產生報價","Cotizaciones preparadas"),type:t("Drafts","草稿","草稿","Borradores"),rows:quoteEntries(quotes)};
  const operations=[
    {title:t("Emails received","已收邮件","已收郵件","Correos recibidos"),type:d.scenario?.live?"163 IMAP":demo,rows:received},
    emailWork,
    {title:t("Manual imports parsed","粘贴与文件导入已解析","貼上與檔案匯入已解析","Importaciones procesadas"),type:local,rows:parsed.map(q=>inquiryEntry(q.id,date(q.created!)))},
    {title:batch,type:local,rows:complete.map(checkEntry)},
    quoteWork,
    {title:t("Replies sent","已发报价邮件","已寄報價郵件","Cotizaciones enviadas"),type:d.scenario?.live?"SMTP":demo,rows:quoteEntries(historySent)},
  ];
  const importedBooks=parsed.flatMap(q=>q.docs?.filter(doc=>doc.kind==="workbook").map((doc,i)=>({...inquiryEntry(q.id),id:q.id+"-"+i,detail:doc.name+" · "+(doc.sheets?.length||0)+" "+t("sheets","个工作表","個工作表","hojas")}))||[]);
  const importMail=parsed.filter(q=>q.docs?.some(doc=>doc.kind==="text")).map(q=>inquiryEntry(q.id));
  const sourceBreakdown=[{title:t("Pasted messages","粘贴正文","貼上正文","Textos pegados"),rows:importMail},{title:t("Spreadsheet files","Excel 文件","Excel 檔案","Archivos Excel"),rows:importedBooks}];
  const qualityGroups=[{name:corrected,rows:scored.filter(r=>r.proposed!==r.confirmed)},{name:supplied,rows:reviews.filter(r=>r.proposed===null)}];
  const maxOp=Math.max(1,...operations.map(s=>s.rows.length));
  const dates=Array.from({length:days},(_,i)=>{
    const start=midnight(now,1-days+i),end=midnight(now,2-days+i);
    const onDay=({stamp}:{stamp:number})=>stamp>=start&&stamp<end;
    return {start,emails:emailWork.rows.filter(onDay),quotes:quoteWork.rows.filter(onDay)};
  });
  const peak=Math.max(1,...dates.map(day=>Math.max(day.emails.length,day.quotes.length)));
  const phases=[t("No inquiries","尚无询价","尚無詢價","Sin consultas"),t("In review","跟进询价","跟進詢價","En revisión"),t("Draft quotation","报价草稿","報價草稿","Con borrador"),t("Quoted","已报价","已報價","Cotizado")];
  const projectGroups:Entry[][]=[[],[],[],[]];
  d.workspace.projects.forEach((p,i)=>{const states=d.list.filter(q=>q.projectId===p.id).map(q=>disposition(q,d.scenario,d.data));const group=!states.length?0:states.some(s=>s==="pending"||s==="processing")?1:states.includes("draft")?2:3;projectGroups[group].push(projectRows[i]);});
  const latestChecks=new Map<string,Lookup>();
  records.checks.forEach(c=>{if(c.done===c.total&&!latestChecks.has(c.inquiry))latestChecks.set(c.inquiry,c)});
  const stockIssues=[...latestChecks.values()].filter(c=>c.exceptions>0).map(checkEntry);
  const pendingTasks = d.variant === "queue" ? intakeInquiries(d.list, "pending", d.data, d.scenario) : pending;
  const currentTasks=[
    {title:t(...statusText.pending),entries:pendingTasks.map(q=>inquiryEntry(q.id)),open:d.variant==="queue"?()=>d.go("tasks","pending"):undefined},
    {title:t(...statusText.processing),entries:processing.map(q=>inquiryEntry(q.id))},
    {title:t("Awaiting project","待归属询价","待歸屬詢價","Por asignar"),entries:unassigned.map(q=>inquiryEntry(q.id))},
    {title:t("Stock needs attention","库存待确认","庫存待確認","Stock por revisar"),entries:stockIssues},
  ];
  const sampleNote=d.scenario?.live?d.scenario.inbox?.address:t("Email processing is a demo replay. Imports and inventory checks use local records.","邮件 AI 为演示回放。导入、人工核对与库存核验取自本地记录。","郵件 AI 為示範重播。匯入、人工覆核與庫存核驗取自本機紀錄。","El correo de IA es una demo. Las importaciones, revisiones y consultas de stock usan registros locales.");
  return <div className="lx-dashboard"><header className="lx-db-heading"><div><h1>{t(...labels.dashboard)}</h1><p>{new Intl.DateTimeFormat(d.locale,{year:"numeric",month:"long",day:"numeric",weekday:"long"}).format(now)}</p></div><div className="lx-period" aria-label={t("Reporting period","统计周期","統計週期","Período")}>{[1,7,30].map(n=><button key={n} data-period={n} aria-pressed={n===days} onClick={()=>{setDays(n);show(null)}}>{n===1?t("Today","今天","今天","Hoy"):n+" "+t("days","天","天","días")}</button>)}</div></header>
  {err&&<div role="alert" className="lx-error">{err}<button onClick={()=>setRetry(n=>n+1)}>{t("Retry","重试","重試","Reintentar")}</button></div>}
  <div className="lx-db-metrics">
    {metric("projects",projectTitle,count(projectRows.length),t("Current total","当前全部项目","目前全部專案","Total actual")+" · +"+newly+" "+t("created this period","本期手动新建","本期手動新增","creados en el período"),<FolderOpen size={16}/>,projectRows)}
    {metric("ai",mailTitle,mailCount(ready.length),inboxLabel+" · "+processing.length+" "+t(...statusText.processing),<Layers3 size={16}/>,ready)}
    {metric("accuracy",accuracyTitle,loaded?pct(correct.length,scored.length):"…",loaded?correct.length+" / "+scored.length+" "+t("reviewed predictions correct","个已核对预测正确","個已覆核預測正確","predicciones revisadas correctas"):"…",<CheckCheck size={16}/>,scored.map(reviewEntry))}
    {metric("speed",speedTitle,duration(quantile(turnaround.map(v=>v.ms),.5)),t("Median","中位数","中位數","Mediana")+" · "+turnaround.length+" "+samples,<Clock3 size={16}/>,timingEntries(turnaround))}
  </div>
  <DashboardShortages days={days}/>
  <div className="lx-db-grid"><section className="lx-db-panel"><div className="lx-db-title"><h2>{t("Work completed","处理量与趋势","處理量與趨勢","Volumen y tendencia")}</h2><BarChart3 size={17}/></div>
    <div className="lx-chart-legend"><i/>{emailWork.title}<i/>{quoteWork.title}</div>
    <div className="lx-db-chart" aria-busy={mailLoading} style={{gridTemplateColumns:"repeat("+days+",minmax(0,1fr))"}}>{dates.map((day,i)=>{
      const label=new Date(day.start).toLocaleDateString(d.locale,{month:"numeric",day:"numeric"});
      const summary=label+" · "+emailWork.title+" "+mailCount(day.emails.length)+" · "+quoteWork.title+" "+count(day.quotes.length);
      return <button key={day.start} title={summary} aria-label={summary} onClick={()=>section(label,[...day.emails,...day.quotes])}>
        <span className="lx-bar-pair"><i style={{height:day.emails.length/peak*100+"%"}}/><i style={{height:day.quotes.length/peak*100+"%"}}/></span>
        <small>{days<=7||(i%7===0&&i<days-4)||i===days-1?label:" "}</small></button>;
    })}</div>
    <div className="lx-period-total">{[emailWork,quoteWork].map(o=><button key={o.title} disabled={o===emailWork&&mailLoading} onClick={()=>section(o.title,o.rows)}>
      <span>{o.title}</span><b>{o===emailWork?mailCount(o.rows.length):count(o.rows.length)}</b><ArrowUpRight size={13}/></button>)}</div></section>
  <section className="lx-db-panel"><div className="lx-db-title"><h2>{t("Needs attention","现在要处理","現在要處理","Pendiente ahora")}</h2><Activity size={17}/></div>
    <div className="lx-db-actions">{currentTasks.map(a=><button key={a.title} onClick={a.open??(()=>section(a.title,a.entries))}><span>{a.title}</span><b>{a.entries.length}</b><ArrowRight size={14}/></button>)}{Boolean(d.scenario?.mail?.unlinked)&&<button onClick={()=>d.go("inbox")}>{t("Unlinked replies","待关联回复","待關聯回覆","Respuestas sin vincular")}<b>{d.scenario?.mail?.unlinked}</b><ArrowRight size={14}/></button>}</div></section></div>
  <div className="lx-db-grid"><section className="lx-db-panel"><div className="lx-db-title"><h2>{t("Automation activity","自动处理明细","自動處理明細","Actividad automatizada")}</h2><small>{t("During period","所选周期","選定週期","En el período")}</small></div><div className="lx-operation-list">{operations.map(o=><button key={o.title} onClick={()=>section(o.title,o.rows)}><span>{o.title}<small>{o.type}</small></span><i><em style={{width:o.rows.length/maxOp*100+"%"}}/></i><b>{o.rows.length}</b></button>)}</div><div className="lx-period-total">{sourceBreakdown.map(s=><button key={s.title} onClick={()=>section(s.title,s.rows)}>{s.title}<b>{s.rows.length}</b><ArrowUpRight size={12}/></button>)}</div><p>{sampleNote}</p></section>
    <section className="lx-db-panel"><div className="lx-db-title"><h2>{t("Recognition quality","识别质量","辨識品質","Calidad de extracción")}</h2></div>
    <div className="lx-quality-fields">{(["sku","qty"] as const).map(field=>{const values=scored.filter(r=>r.field===field),valid=values.filter(r=>r.proposed===r.confirmed);const name=field==="sku"?t("Model / SKU","商品型号","商品型號","Modelo / SKU"):t("Quantity","数量","數量","Cantidad");return <button key={field} onClick={()=>section(name,values.map(reviewEntry))}><b>{name}</b><strong>{loaded?pct(valid.length,values.length):"…"}</strong><small>{valid.length} / {values.length}</small></button>})}</div>
    <div className="lx-coverage"><span>{t("Inquiries reviewed · current","已人工核对的询价 · 当前","已人工覆核的詢價 · 目前","Consultas revisadas · actual")}</span><button title={t("Open reviewed inquiries","查看已核对询价","查看已覆核詢價","Ver consultas revisadas")} onClick={()=>section(t("Reviewed inquiries","已核对询价","已覆核詢價","Consultas revisadas"),covered.map(id=>inquiryEntry(id)))}>{covered.length} / {reviewable.length}</button>{Boolean(unreviewed.length)&&<button onClick={()=>section(t("Awaiting first review","待首次人工核对","待首次人工覆核","Pendientes de primera revisión"),unreviewed.map(id=>inquiryEntry(id)))}>{t("Review queue","待核对","待覆核","Por revisar")}<ArrowUpRight size={12}/></button>}</div><div className="lx-db-actions">{qualityGroups.map(({name,rows})=><button key={name} onClick={()=>section(name,rows.map(reviewEntry))}><span>{name}</span><b>{rows.length}</b><ArrowRight size={14}/></button>)}</div><p>{t("Compared with your first explicit review. A missing prediction is counted separately. No reviewed predictions yet shows —.","首次预测与人工首次核对值一致，计为正确。缺失预测单列人工补全；没有已核对预测时显示 —。","首次預測與人工首次覆核值一致，計為正確。缺漏另計人工補全，尚無已覆核預測時顯示 —。","Se compara con la primera revisión humana. Las predicciones ausentes se cuentan aparte. Sin predicciones revisadas se muestra —.")}</p>{!scored.length&&pending[0]&&<button className="lx-check-example" onClick={()=>d.go("review",pending[0].id)}>{t("Review the first inquiry","去核对第一份询价","前往覆核第一份詢價","Revisar la primera consulta")}<ArrowRight size={13}/></button>}</section></div>
  <div className="lx-db-grid"><section className="lx-db-panel"><div className="lx-db-title"><h2>{t("Execution time","执行效率","執行效率","Tiempos de ejecución")}</h2></div>
    <div className="lx-timing-table"><div><span>{t("Step","环节","環節","Etapa")}</span><span>{t("Median","中位数","中位數","Mediana")}</span><span>P90</span><span>{t("Samples","样本","樣本","Muestras")}</span></div>
    {([{title:t("Receipt to extraction start","收件至开始提取","收件至開始擷取","Recepción hasta el inicio"),rows:waitTimes},{title:t("Item extraction","商品明细提取","商品明細擷取","Extracción de artículos"),rows:aiTimes},{title:t("Model call","模型调用","模型呼叫","Llamada al modelo"),rows:modelTimes},{title:t("Local document import","本地文件解析","本機檔案解析","Importación local"),rows:importTimes},{title:t("Local stock lookup","本地库存核验","本機庫存核驗","Consulta de stock local"),rows:lookupTimes},{title:speedTitle,rows:turnaround}]).map(s=><button key={s.title} onClick={()=>section(s.title,timingEntries(s.rows))}><span>{s.title}</span><b>{duration(quantile(s.rows.map(r=>r.ms),.5))}</b><b>{duration(quantile(s.rows.map(r=>r.ms),.9))}</b><span>{s.rows.length}</span></button>)}</div></section>
    <section className="lx-db-panel"><div className="lx-db-title"><h2>{t("Project status","项目进展","專案進展","Estado de proyectos")}</h2><small>{t("Current","当前","目前","Actual")}</small></div><div className="lx-db-actions">{phases.map((name,i)=><button key={name} onClick={()=>section(name,projectGroups[i])}><span>{name}</span><b>{projectGroups[i].length}</b><ArrowRight size={14}/></button>)}</div></section></div>
  <dialog ref={dialog} className="lx-drill-dialog" onCancel={()=>show(null)} onClick={e=>{if(e.target===e.currentTarget)show(null)}}><div><header><h2>{detail?.title}</h2><button aria-label={t("Close","关闭","關閉","Cerrar")} onClick={()=>show(null)}><X size={16}/></button></header>
    {detail?.entries.length?<div className="lx-drill-list">{detail.entries.map((e,i)=><button key={e.id+i} onClick={()=>open(e)}><span><b>{e.title}</b><small>{e.detail}</small></span><ArrowUpRight size={15}/></button>)}</div>:<p>{t("No matching records.","暂无符合条件的记录。","暫無符合條件的紀錄。","No hay registros para este indicador.")}</p>}</div></dialog>
  </div>
}
