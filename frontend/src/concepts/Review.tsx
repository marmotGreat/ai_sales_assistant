import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import CatalogModelSelect from "../components/CatalogModelSelect";
import { catalogDescription } from "../lib/productText";
import { ArrowRight, Check, ChevronRight, CircleDashed, Crosshair, FileSpreadsheet, FileText, Link2, Mail, ScanLine, SlidersHorizontal } from "lucide-react";
import { usd } from "../lib/model";
import { useDesk } from "./context";
import { disposition, inSource, langNames, stageText, statusText, useText, type CheckBatch, type Inquiry, type Mapping, type Sheet, type SourceFocus, type Stage } from "./model";
import { colName, demands, sourceMap, sources, type Demand } from "./sources";
import RecognitionTable from "../components/RecognitionTable";
import { differences, queryRows, Verification } from "./Verification";
import { MailThread } from "./MailThread";
import { consolidate, recordReview } from "./ordering";
import { DocumentScan } from "./LoadingState";
import { WorkbookPreview } from "./WorkbookPreview";
import { ResultRowButton, ResultRowDialog } from "./ResultRowDialog";

export function Tabs({q,active,onChange,panelId}:{q:Inquiry;active:number;onChange:(i:number)=>void;panelId?:string}){
  const t=useText(), docs=useMemo(()=>sources(q),[q.id,q.docs,q.project,q.client]);
  return <div className="lx-source-tabs" role="tablist" aria-label={t("Sources","来源","來源","Fuentes")}>
    {docs.map((doc,i)=><button type="button" role="tab" aria-selected={active===i} tabIndex={active===i?0:-1}
      id={panelId?`${panelId}-tab-${i}`:undefined} aria-controls={panelId} key={i} onClick={()=>onChange(i)}
      onKeyDown={e=>{
        const targets:Record<string,number>={ArrowRight:(i+1)%docs.length,ArrowLeft:(i+docs.length-1)%docs.length,Home:0,End:docs.length-1};
        const next=targets[e.key];
        if(next===undefined)return;
        e.preventDefault();
        e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
        onChange(next);
      }}>
      {doc.kind==="text"?<Mail size={15} aria-hidden="true"/>:<FileSpreadsheet size={15} aria-hidden="true"/>}
      {doc.name||t("Email body","邮件正文","郵件正文","Cuerpo del correo")}
    </button>)}
  </div>;
}
export function Original({q,focus,onSheet,onSource,scanning=false,paneControl}:{q:Inquiry;focus:SourceFocus;onSheet?:(i:number)=>void;onSource?:(i:number)=>void;scanning?:boolean;paneControl?:ReactNode}){
  const t=useText(), panelId=useId(), viewport=useRef<HTMLDivElement>(null);
  const docs=useMemo(()=>sources(q),[q.docs,q.id,q.project,q.client]),doc=docs[focus.tab]||docs[0];
  const index=Math.min(focus.sheet||0,(doc.sheets?.length||1)-1),sourceKey=q.id+"/"+focus.tab+"/"+index;
  useEffect(()=>{
    if(doc.kind!=="text"||!/^p\d+$/.test(focus.anchor))return;
    const el=viewport.current,field=el?.querySelector<HTMLElement>(`[data-anchor="${focus.anchor}"]`);
    if(!el||!field||el.scrollHeight<=el.clientHeight)return;
    const v=el.getBoundingClientRect(),a=(field.querySelector("mark")||field).getBoundingClientRect();
    if(a.top<v.top||a.bottom>v.bottom)el.scrollTop+=a.top-v.top-(el.clientHeight-a.height)/2;
  },[doc,focus]);
  const content=doc.kind==="text"?<div className="lx-letter"><span className="lx-caps">{q.client||q.project}</span><h3>{q.subject}</h3><div className="lx-envelope"><span className="lx-monogram">{q.initials}</span><div><b>{q.sender}</b><small>{q.time}</small></div></div><div className="lx-letter-text" lang={doc.lang}>
    {(doc.text||"").split(/\r?\n/).map((line,i)=>{
      const anchor="p"+i,active=focus.anchor===anchor,range=active?focus.range:undefined;
      const exact=range&&range[0]>=0&&range[0]<range[1]&&range[1]<=line.length;
      return <p key={anchor} data-anchor={anchor} className={active&&!exact?"source-highlight":undefined}>
        {exact?<>{line.slice(0,range[0])}<mark className="source-highlight">{line.slice(range[0],range[1])}</mark>{line.slice(range[1])}</>:line||" "}
      </p>;
    })}</div></div>
    :doc.sheets?.[index]&&<WorkbookPreview key={sourceKey} doc={doc} sheetIndex={index} focus={focus} onSheet={onSheet}/>;
  const heading=<><FileText size={onSource?19:16} aria-hidden="true"/>{t("Original source","原文","原文","Original")}</>;
  return <section className="lx-source-pane">
    <header className="lx-pane-head">{onSource?<h2>{heading}</h2>:<span>{heading}</span>}
      <div className="so-original-tools"><small>{langNames[doc.lang]}</small>{paneControl}</div>
    </header>
    {onSource&&<Tabs q={q} active={focus.tab} onChange={onSource} panelId={panelId}/>}
    <div className="lx-document-frame">
      <div ref={viewport} className={"so-source-body "+(doc.kind==="workbook"?"so-workbook-body":"so-mail-body")} id={panelId}
        role={onSource?"tabpanel":undefined} tabIndex={onSource?0:undefined} aria-labelledby={onSource?`${panelId}-tab-${focus.tab}`:undefined}>{content}</div>
      <DocumentScan key={sourceKey} busy={scanning}/>
    </div>
  </section>;
}
export function ColumnMapping({sheet,mapping,onChange}:{sheet:Sheet;mapping:Mapping;onChange:(m:Mapping)=>void}){
  const t=useText(),cols=Math.max(1,...sheet.rows.map(row=>row.length));
  return <details className="lx-mapping" open={mapping.qty<0||(mapping.sku<0&&mapping.description<0)||undefined}>
    <summary><SlidersHorizontal size={14}/>{t("Column mapping","表头与列对应","表頭與欄位對應","Asignación de columnas")}</summary>
    <div><label>{t("Header row","表头所在行","表頭所在列","Fila de encabezado")}
      <input type="number" min={1} max={Math.max(1,sheet.rows.length)} value={mapping.header+1} onChange={e=>onChange({...mapping,header:Math.max(0,Math.min(sheet.rows.length-1,Number(e.target.value)-1))})}/></label>
    {(["sku","qty","description"] as const).map((key,i)=><label key={key}>{[t("Model","型号","型號","Modelo"),t("Quantity","数量","數量","Cantidad"),t("Description","描述","描述","Descripción")][i]}
      <select aria-label={"map-"+key} value={mapping[key]} onChange={e=>onChange({...mapping,[key]:Number(e.target.value)})}><option value={-1}>—</option>{Array.from({length:cols},(_,c)=><option key={c} value={c}>{colName(c)} · {sheet.rows[mapping.header]?.[c]||""}</option>)}</select></label>)}</div></details>
}
export function QuantityComparison({ item, tag, onLocate, onChoose, disabled = false }: {
  item: Demand; tag: (tab: number) => string; onLocate: (at: SourceFocus) => void;
  onChoose: (qty: number, at: SourceFocus) => void; disabled?: boolean;
}) {
  const t = useText();
  return <div className="so-discrepancy">
    <b>{t("Check the source quantities","核对各来源数量","核對各來源數量","Compara las cantidades de origen")}</b>
    {item.options.map(option => {
      const at = item.evidence.find(e => e.at.tab === option.tab)!.qtyAt;
      return <div key={option.tab}><button type="button" onClick={() => onLocate(at)}>
        <Link2 size={12}/>{tag(option.tab)} · {at.anchor} · {option.qty}</button>
        <button type="button" data-choose-qty={option.qty} disabled={disabled} aria-pressed={item.qty === option.qty}
          onClick={() => onChoose(option.qty, at)}>{t("Use","采用","採用","Usar")} {option.qty}</button></div>;
    })}
  </div>;
}
const emptyEdits:Record<string,unknown>={};
export function Review({q}:{q:Inquiry}){
  const d=useDesk(),t=useText(),docs=useMemo(()=>sources(q),[q.id,q.docs,q.project,q.client]),edits=d.workspace.edits[q.id]||emptyEdits;
  const items=useMemo(()=>demands(docs,edits,d.catalog),[docs,edits,d.catalog]),status=disposition(q,d.scenario,d.data);
  const tab=Math.min(d.focus.tab,docs.length-1),doc=docs[tab],sheetNo=Math.min(d.focus.sheet||0,(doc.sheets?.length||1)-1),sheet=doc.sheets?.[sheetNo];
  const [batch,setBatch]=useState<CheckBatch|null>(null),[busy,setBusy]=useState(false),[err,setErr]=useState(""),[changed,setChanged]=useState<{old:CheckBatch;next:CheckBatch}|null>(null);
  const [discount,setDiscount]=useState(Number(edits.discount)||0);
  const [expandedItem, setExpandedItem] = useState("");
  const [rowAction,setRowAction]=useState<"add"|Demand|null>(null);

  const reviewed=(d.workspace.history[q.id]||[]).some(e=>e.action==="reviewFields");
  async function confirmFields(){
    setBusy(true);setErr("");
    try{
      await recordReview(d,q,items);
      d.announce(t("First review recorded","已记录首次人工核对","已記錄首次人工覆核","Primera revisión registrada"));
    }catch(e){setErr((e as Error).message)}finally{setBusy(false)}
  }
  const accept=(f:SourceFocus)=>d.setFocus(f);
  async function edit(key:string,value:unknown,before:string,at?:SourceFocus){setErr("");try{await d.api("evidence",{inquiry:q.id,key,value,before});await d.refresh();setChanged(null);if(at)accept(at);}catch(e){setErr((e as Error).message);}}
  const lines=consolidate(items.filter(x=>x.product&&x.qty).map(x=>({product:x.product,qty:x.qty!})));
  const allResolved=items.length>0&&items.every(x=>x.qty&&x.product);
  const tag=(i:number)=>docs[i].name||t("Email body","邮件正文","郵件正文","Correo");
  const make=(result:CheckBatch)=>{const quote=d.createQuote(q.id,d.project.name,lines,discount,result);if(quote)d.openQuote(quote.id);};
  async function prepare(){if(!allResolved||!batch)return;setBusy(true);setErr("");try{
    const next=await queryRows(d.api,d.project.id,q.id,lines,true);
    if(next.rows.some(r=>r.unit==null))throw Error(t("A price still needs verification.","有商品单价尚待核验。","有商品單價尚待核驗。","Falta verificar un precio."));
    if(differences(batch,next).length)setChanged({old:batch,next});else make(next);
  }catch(e){setErr((e as Error).message);}finally{setBusy(false);}}
  const mapping=sheet?sourceMap(doc,tab,sheetNo,edits):null;
  const columns = [
    { key: "model", label: t("Catalog model","目录型号","目錄型號","Modelo del catálogo") },
    { key: "description", label: t("Description","商品描述","商品描述","Descripción") },
    { key: "sourceModel", label: t("Source model","原文型号","原文型號","Modelo original"), note: inSource(doc.lang,"Model","型号 / Model","型號 / Model","Modelo / Model") },
    { key: "sourceQty", label: t("Source quantity","原文数量","原文數量","Cantidad original"), note: inSource(doc.lang,"Quantity","数量 / Quantity","數量 / Quantity","Cantidad / Quantity") },
    { key: "qty", label: t("Quote quantity","报价数量","報價數量","Cantidad a cotizar") },
    { key: "actions", label: t("Edit","操作","操作","Editar") },
  ];
  const docLines=items.filter(item=>item.evidence.some(e=>e.at.tab===tab&&(doc.kind==="text"||e.at.sheet===sheetNo)));
  return <div className="lx-embedded-review"><Tabs q={q} active={tab} onChange={i=>accept({tab:i,sheet:0,anchor:""})}/>
    <div className="lx-proof-grid"><Original q={q} scanning={status==="processing"} focus={d.focus.tab===tab?d.focus:{...d.focus,tab}} onSheet={i=>accept({tab,sheet:i,anchor:""})}/>
    <section className="lx-result-pane"><div className="lx-pane-head"><span><ScanLine size={16}/>{t("Recognition results","识别结果","辨識結果","Resultados")}</span><small>{doc.lang==="en"?"English":langNames[doc.lang]+" / English"}</small></div>
    {status==="processing"?<div className="lx-processing"><CircleDashed size={26}/><h2>{t(...statusText.processing)}</h2><p>{t("The original is available. Results refresh automatically.","可以先看原文，识别结果会自动出现。","可先閱讀原文，辨識結果會自動顯示。","La fuente está disponible. Los resultados se actualizan automáticamente.")}</p><small>{t(...stageText[d.scenario?.stages[q.id]||"received"])}</small></div>:
    <div className="lx-result-body">
    <ResultRowButton disabled={busy} onClick={()=>setRowAction("add")}/>
    {sheet&&mapping&&<ColumnMapping key={tab+"-"+sheetNo} sheet={sheet} mapping={mapping} onChange={m=>void edit("map:"+tab+":"+sheetNo,m,JSON.stringify(mapping))}/>} 
    <RecognitionTable label={t("Recognition results","识别结果","辨識結果","Resultados")} columns={columns}
      empty={!docLines.length ? t("No product lines found. Check the column mapping or add a list of models.","此来源尚未识别到商品行。可检查列对应或补充型号清单。","此來源尚無商品列。可檢查欄位對應或補充型號清單。","No hay líneas reconocidas. Revisa las columnas o agrega una lista de SKU.") : undefined}>
      {docLines.map(item => {
        const local = item.evidence.filter(e => e.at.tab === tab && (doc.kind === "text" || e.at.sheet === sheetNo));
        const rowKey = JSON.stringify([tab, sheetNo, item.key]);
        const product = d.catalog[item.product];
        const hasOptions = item.options.length > 0 && (item.qty === null || new Set(item.options.map(o => o.qty)).size > 1);
        return <Fragment key={rowKey}>
          <tr className="rec-product-row" data-rec-row={item.key}>
            <td><CatalogModelSelect aria-label={"SKU " + item.key} catalog={d.catalog} locale={d.locale} value={item.product}
              candidates={item.choices} disabled={busy} onSelectModel={async id=>{
                setBusy(true);setErr("");
                const expected=edits["sku:"+item.key]??null;
                try {
                  await d.api("correct-result",{inquiry:q.id,item:item.key,tab,language:doc.lang,expectedModel:expected,
                    changes:{model:{value:id,before:item.product,expected}}});
                  await d.refresh();setBatch(null);setChanged(null);
                } catch(e){setErr((e as Error).message)} finally{setBusy(false)}
              }}/></td>
            <td>{item.manual && product ? catalogDescription(product,doc.lang) : <button type="button" className="rec-source-ref" onClick={()=>accept({...local[0].descriptionAt})}>
              {product ? catalogDescription(product,doc.lang) : local[0].description || item.label}<Crosshair size={12}/></button>}</td>
            <td>{item.manual ? "—" : local.map((e, i) => <button className="rec-source-ref" key={i} title={e.at.anchor}
              onClick={() => accept(e.at)}>{e.label}<Crosshair size={12}/></button>)}</td>
            <td>{item.manual ? "—" : local.map((e, i) => <button className="rec-source-ref" key={i} title={e.qtyAt.anchor}
              onClick={() => accept(e.qtyAt)}>{e.qty ?? "—"}<Crosshair size={12}/></button>)}</td>
            <td><input key={String(item.qty)} aria-label={"Qty " + item.key} type="number" min="1" max="999999"
              defaultValue={item.qty ?? ""} placeholder="—" onBlur={e => {
                const qty = Number(e.target.value);
                if (Number.isInteger(qty) && qty > 0 && qty <= 999999 && qty !== item.qty) void edit("qty:" + item.key, qty, String(item.qty ?? "—"));
              }}/>
              {hasOptions && <button className="rec-disclosure" aria-expanded={expandedItem === rowKey}
                onClick={() => setExpandedItem(expandedItem === rowKey ? "" : rowKey)}><ChevronRight size={12}/>{t("Review quantity","核对数量","核對數量","Revisar cantidad")}</button>}
            </td>
            <td><ResultRowButton item={item} disabled={busy} onClick={()=>setRowAction(item)}/></td>
          </tr>
          {hasOptions && expandedItem === rowKey && <tr className="rec-detail-row"><td colSpan={columns.length}>
            <QuantityComparison item={item} tag={tag} onLocate={accept}
              onChoose={(qty, at) => void edit("qty:" + item.key, qty, item.options.map(o => o.qty).join(" / "), at)}/>
          </td></tr>}
        </Fragment>;
      })}
    </RecognitionTable>
    {rowAction&&<ResultRowDialog inquiry={q.id} tab={tab} sheet={sheetNo} language={doc.lang} action={rowAction}
      onClose={()=>setRowAction(null)} onSaved={()=>{setBatch(null);setChanged(null)}}/>}
    {doc.kind==="text"&&doc.translation&&doc.lang!=="en"&&<details className="lx-translation"><summary>{t("Original and English translation","原文与英语译文","原文與英語譯文","Original y traducción al inglés")}</summary>{doc.text!.split("\n").map((p,i)=><div key={i}><p>{p}</p><small>{doc.translation!.split("\n")[i]}</small></div>)}</details>}
    </div>}</section></div>
    {status!=="processing"&&<><Verification inquiry={q.id} project={d.project.id} rows={lines} onReady={setBatch}/>{changed&&<div className="lx-conflict"><b>{t("Values changed during recheck","复查时数值已变化","複查時數值已變更","Valores actualizados")}</b>{differences(changed.old,changed.next).map(x=>{const old=changed.old.rows.find(o=>o.product===x.product);return <p key={x.product}>{x.product} · {usd(old?.unit??0)} → {usd(x.unit??0)} · {old?.onHand??"—"} → {x.onHand??"—"}</p>})}<button onClick={()=>make(changed.next)}>{t("Use refreshed values","采用最新值生成草稿","採用最新值建立草稿","Usar valores actualizados")}</button></div>}
    <div className="lx-review-actions"><button data-review-fields disabled={busy||!allResolved} onClick={confirmFields}><Check size={14}/>{reviewed?t("Fields reviewed","字段已核对","欄位已覆核","Campos revisados"):t("Confirm model & quantity","确认型号与数量","確認型號與數量","Confirmar modelo y cantidad")}</button><label>{t("Demo discount","模拟折扣","模擬折扣","Descuento de demo")}<select value={discount} onChange={e=>setDiscount(Number(e.target.value))}>{[0,5,10].map(n=><option key={n} value={n}>{n}%</option>)}</select></label><button className="lx-dark" data-prepare-quote disabled={busy||!allResolved||!batch||batch.rows.some(x=>x.unit==null)} onClick={prepare}>{busy?t("Rechecking…","正在复查…","正在複查…","Verificando…"):t("Recheck & prepare quote","复查并生成报价","複查並建立報價","Verificar y cotizar")}<ArrowRight size={14}/></button></div></>}
    <MailThread q={q} items={items}/>{err&&<p role="alert" className="lx-form-error">{err}</p>}</div>
}
