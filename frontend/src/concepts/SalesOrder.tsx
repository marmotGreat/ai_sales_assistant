import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronsLeft, ChevronsRight, FileSpreadsheet, Frame, Mail, Plus, ScanLine } from "lucide-react";
import { usd } from "../lib/model";
import { useDesk } from "./context";
import { disposition, langNames, locales, useText, type CheckBatch, type Inquiry, type SourceFocus } from "./model";
import { Buyers, Cart, OrderFooter, OrderSteps } from "./OrderParts";
import { ProjectLink } from "./ProjectPicker";
import { catalogDescription, productName } from "../lib/productText";
import { MaterialChoice } from "./MaterialChoice";
import { consolidate, mergeRecognized, orderFromLayout, rateFor, recordReview, useOrder } from "./ordering";
import { ColumnMapping, Original, QuantityComparison } from "./Review";
import { sourceMap, sources, type Demand } from "./sources";
import { LoadingState } from "./LoadingState";
import RecognitionTable, { type ResultColumn } from "../components/RecognitionTable";
import { useOrderRecognition } from "./useOrderRecognition";
import { correctionKeys, correctionsFor, RecognitionEditor, type EditSession } from "./RecognitionEditor";
import { ResultRowButton, ResultRowDialog } from "./ResultRowDialog";
import { differences, queryRows, Verification } from "./Verification";

const defaultSourceWidth = 44;
const compactSourceWidth = 32;

function OrderTitle({q}:{q:Inquiry}){
  const t=useText(),{orderEntry}=useDesk();
  if(q.floorPlan)return <header className="so-order-title"><ProjectLink/><h1>{q.subject}</h1><p><Frame size={15}/>
    {t("Room layout","房间布局","房間配置","Plano de sala")} · {q.floorPlan.room.width/12} × {q.floorPlan.room.depth/12} ft</p></header>;
  const SubjectHeading = orderEntry==="needs" ? "h2" : "h1";
  return <header className="so-order-title"><ProjectLink/><SubjectHeading>{q.subject}</SubjectHeading><p><Mail size={15}/>{t("From","发件人","寄件人","Remitente")} <b>{q.sender}</b></p></header>
}
export function SalesOrder({q}:{q:Inquiry}){
  const d=useDesk(),t=useText(),{draft,update}=useOrder(q.id);
  const docs=useMemo(()=>sources(q),[q.docs,q.id,q.client,q.project]);
  const edits=d.workspace.edits[q.id];
  const resultSource=d.focus.resultSource??d.focus;
  const tab=Math.min(resultSource.tab,docs.length-1),doc=docs[tab],sheetNo=Math.min(resultSource.sheet||0,(doc.sheets?.length||1)-1),sheet=doc.sheets?.[sheetNo];
  const sourceKey=tab+"/"+sheetNo, displayedSource=useDeferredValue(sourceKey), switching=displayedSource!==sourceKey;
  const mapping=sheet?sourceMap(doc,tab,sheetNo,edits||{}):null;
  const [error,setError]=useState(""),[working,setWorking]=useState(false);
  const [drafts,setDrafts]=useState<Record<string,EditSession>>({}), [saving,setSaving]=useState("");
  const [rowAction,setRowAction]=useState<"add"|Demand|null>(null);
  const [excluded,setExcluded]=useState<Set<string>>(()=>new Set());
  const pending=Object.values(drafts);
  const lock=useRef(false);
  const [sourceWidth,setSourceWidth]=useState(defaultSourceWidth);
  const compactSource=sourceWidth===compactSourceWidth;
  const previousWidth=useRef(defaultSourceWidth);
  const split=useRef<HTMLDivElement>(null);
  function toggleSourceWidth(){
    if(compactSource){setSourceWidth(previousWidth.current);return}
    previousWidth.current=sourceWidth;
    setSourceWidth(compactSourceWidth);
  }
  const processing=disposition(q,d.scenario,d.data)==="processing";
  const recognition=useOrderRecognition(docs,edits,d.catalog,processing), items=recognition.items;
  const extractionLogged=useRef(false);
  useEffect(()=>{
    if (extractionLogged.current || recognition.loading || recognition.failed || q.floorPlan || q.recognition ||
        d.scenario?.events[q.id]?.ready || d.workspace.history[q.id]?.some(e=>e.action==="aiExtract")) return;
    extractionLogged.current=true;
    void d.api("recognized",{inquiry:q.id,count:items.length}).then(d.refresh).catch(()=>{extractionLogged.current=false});
  },[d.api,d.refresh,d.scenario,d.workspace.history,q.id,q.floorPlan,items.length,recognition.loading,recognition.failed]);
  const loading=recognition.loading||switching;
  const visible=items.flatMap(item=>{
    const ev=item.evidence.find(e=>e.at.tab===tab&&(!sheet||e.at.sheet===sheetNo));
    return ev?[{item,ev}]:[];
  });
  const readyItems=items.filter(item=>d.catalog[item.product]&&item.qty);
  const cartByKey=new Map(draft.cart.map(line=>[line.key,line]));
  function inCart(item:Demand){
    const line=cartByKey.get(item.key);
    return !!line&&line.requested===item.product&&line.qty===item.qty;
  }
  const available=readyItems.filter(item=>!inCart(item));
  const selected=available.filter(item=>!excluded.has(item.key));
  const allSelected=available.length>0&&selected.length===available.length;
  const resultId=useId(),formId=useId();
  function selectItem(key:string,checked:boolean){
    setExcluded(old=>{const next=new Set(old);if(checked)next.delete(key);else next.add(key);return next});
  }
  const columns: ResultColumn[] = [
    { key: "model", label: t("Model ID","型号","型號","Modelo") },
    { key: "qty", label: t("Quantity","数量","數量","Cantidad") },
    { key: "productName", label: t("Product name","商品名称","商品名稱","Nombre del producto") },
    { key: "description", label: t("Description","描述","描述","Descripción"), note: langNames[doc.lang] },
    ...(doc.lang === "en" ? [] : [{ key: "english", label: t("Description","描述","描述","Descripción"), note: "English" }]),
    { key: "recognitionType", label: t("Recognition type","识别类型","辨識類型","Tipo de identificación") },
    { key: "total", label: t("Catalog total","目录价小计","目錄價小計","Total de catálogo"), note: "USD" },
    { key: "actions", label: t("Edit","操作","操作","Editar") },
  ];
  const tag=(i:number)=>docs[i].name||t("Email","邮件正文","郵件正文","Correo");
  function draftKey(s:Pick<EditSession,"tab"|"sheet"|"item">){return JSON.stringify([s.tab,s.sheet,s.item])}
  function discard(key:string){
    setDrafts(prev=>{const next={...prev};delete next[key];return next});
  }
  function change(session:EditSession){
    const key=draftKey(session);setError("");
    if(Object.entries(session.values).every(([k,v])=>session.initial[k as keyof typeof session.initial]===v))discard(key);
    else setDrafts(prev=>({...prev,[key]:session}));
  }
  function syncCart(key:string,model?:string,qty?:number){
    if((!model&&!qty)||!draft.cart.some(r=>r.key===key))return;
    update(old=>({...old,cart:old.cart.map(r=>r.key!==key?r:{...r,
      requested:model??r.requested,product:model&&model!==r.requested?model:r.product,qty:qty??r.qty})}));
  }
  async function saveCorrections(){
    if(lock.current||!pending.length)return;
    lock.current=true;setWorking(true);setError("");
    let active=pending[0],applied=false;
    try{
      const editsToSave=pending.map(session=>{
        active=session;
        return {session,changes:correctionsFor(session,d.catalog,t)};
      });
      for(const {session,changes} of editsToSave){
        active=session;
        const key=draftKey(session);
        if(Object.keys(changes).length){
          setSaving(key);
          await d.api("correct-result",{inquiry:q.id,item:session.item,tab:session.tab,language:session.language,
            expectedModel:session.previous.model??null,changes});
          applied=true;
          syncCart(session.item,typeof changes.model?.value==="string"?changes.model.value:undefined,
            typeof changes.qty?.value==="number"?changes.qty.value:undefined);
        }
        discard(key);
      }
      if(applied)await d.refresh();
      d.announce(t("Changes saved","修改已保存","修改已儲存","Cambios guardados"));
    }catch(e){
      let message=(e as Error).message;
      const conflict=message.includes("changed while");
      if(applied||conflict)await d.refresh().catch(()=>{});
      if(conflict)message=t("This line has changed. Discard the pending edits to see its latest values.","该商品已有新值，撤销待保存的修改后可重新核对。","此商品已有新值，撤銷待儲存的修改後可重新核對。","Esta línea ha cambiado. Descarta los cambios pendientes para revisar los valores actuales.");
      setError(active.item+" · "+message);
      d.setFocus({tab:active.tab,sheet:active.sheet,anchor:""});
    }finally{lock.current=false;setSaving("");setWorking(false)}
  }
  async function edit(key:string,value:unknown,before:string,focus?:SourceFocus){
    if(lock.current)return;lock.current=true;setWorking(true);setError("");
    try{
      await d.api("evidence",{inquiry:q.id,key,value,before});
      if(key.startsWith("qty:")&&typeof value==="number")syncCart(key.slice(4),undefined,value);
      if(key.startsWith("sku:")&&typeof value==="string"&&value)syncCart(key.slice(4),value);
      await d.refresh();if(focus)d.setFocus(focus);
    }catch(e){setError((e as Error).message)}finally{lock.current=false;setWorking(false)}
  }
  async function add(selected:Demand[]){
    if(!selected.length||lock.current)return;lock.current=true;setWorking(true);setError("");
    try{
      await recordReview(d,q,selected);
      update(old=>({...old,cart:mergeRecognized(old.cart,selected)}));
      d.announce(t("Cart updated","购物车已更新","購物車已更新","Carrito actualizado"));
    }catch(e){setError((e as Error).message)}finally{lock.current=false;setWorking(false)}
  }
  return <div className="so-workflow"><OrderSteps step={1} inquiry={q.id} canChoose={draft.cart.length>0&&!processing&&!working&&!pending.length}/>
    <div className="so-page so-order"><OrderTitle q={q}/>
    <div className="so-review-grid" ref={split} style={{"--so-source-width":sourceWidth+"%"} as React.CSSProperties}><div className="so-original-column">
      <Original q={q} focus={d.focus} scanning={loading} onSource={i=>d.setFocus({tab:i,sheet:0,anchor:""})} onSheet={i=>d.setFocus({tab:d.focus.tab,sheet:i,anchor:""})}
        paneControl={<button type="button" className="so-original-width" aria-pressed={compactSource} onClick={toggleSourceWidth}>
          {compactSource?<ChevronsRight size={15}/>:<ChevronsLeft size={15}/>}
          {compactSource?t("Restore width","恢复栏宽","恢復欄寬","Restablecer ancho"):t("Narrow pane","收窄原文","縮窄原文","Estrechar panel")}
        </button>}/>
    </div>
    <div className="so-source-divider" role="separator" tabIndex={0} aria-orientation="vertical" aria-valuemin={compactSourceWidth} aria-valuemax={64} aria-valuenow={sourceWidth}
      aria-label={t("Original pane width","调整原文栏宽度","調整原文欄寬度","Ajustar ancho del original")} title={t("Drag to resize the original pane","左右拖动调整原文栏宽度","左右拖曳調整原文欄寬度","Arrastra para ajustar el ancho")}
      onPointerDown={e=>{if(e.button===0)e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId)||!split.current)return;const r=split.current.getBoundingClientRect();setSourceWidth(Math.max(compactSourceWidth,Math.min(64,Math.round((e.clientX-r.left)*100/r.width))))}}
      onDoubleClick={()=>setSourceWidth(defaultSourceWidth)} onKeyDown={e=>{if(e.key==="Home"){e.preventDefault();setSourceWidth(defaultSourceWidth)}else if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setSourceWidth(w=>Math.min(64,Math.max(compactSourceWidth,w+(e.key==="ArrowLeft"?-2:2))))}}}><i/></div>
    <div className="so-result-column"><section className="so-panel so-recognition"><header><h2><ScanLine size={19} aria-hidden="true"/>{t("Recognition results","识别结果","辨識結果","Resultados de extracción")}</h2><small>{doc.lang==="en"?"English":langNames[doc.lang]+" / English"}</small></header>
    <div className="so-result-source" data-result-source={tab}>{doc.kind==="workbook"?<FileSpreadsheet size={15}/>:<Mail size={15}/>}
      <span>{doc.name||t("Email body","邮件正文","郵件正文","Cuerpo del correo")}{sheet&&" · "+sheet.name}</span>
      {working&&<LoadingState>{t("Saving…","正在保存…","正在儲存…","Guardando…")}</LoadingState>}
    </div>
    {error&&<p className="lx-form-error so-result-error" role="alert">{error}</p>}
    {pending.some(s=>s.tab!==tab||s.sheet!==sheetNo)&&<div className="so-edit-return">{pending.filter(s=>s.tab!==tab||s.sheet!==sheetNo).slice(0,1).map(s=><button key={draftKey(s)} onClick={()=>d.setFocus({tab:s.tab,sheet:s.sheet,anchor:""})}>{t("Unsaved changes","有修改待保存","有修改待儲存","Cambios sin guardar")} · {tag(s.tab)}</button>)}</div>}
    {processing||(loading&&!items.length)?<LoadingState className="so-pane-loading">{processing?t("Recognizing this inquiry…","正在识别这份询价…","正在辨識此詢價…","Procesando esta consulta…"):t("Loading recognition results…","正在加载识别结果…","正在載入辨識結果…","Cargando los resultados…")}</LoadingState>:
    recognition.failed?<div className="so-rec-error"><p role="alert">{t("Couldn’t load the results.","识别结果加载失败。","辨識結果載入失敗。","No se pudieron cargar los resultados.")}</p><button onClick={recognition.retry}>{t("Retry","重新加载","重新載入","Reintentar")}</button></div>:<>
    {sheet&&mapping&&<ColumnMapping key={tab+"-"+sheetNo} sheet={sheet} mapping={mapping} onChange={m=>void edit("map:"+tab+":"+sheetNo,m,JSON.stringify(mapping))}/>}
    {doc.kind==="text"&&doc.translation&&doc.lang!=="en"&&<details className="lx-translation"><summary>{t("Original and English translation","正文双语对照","正文雙語對照","Original y traducción al inglés")}</summary>{doc.text?.split("\n").map((s,i)=><div key={i}><p>{s}</p><small>{doc.translation?.split("\n")[i]}</small></div>)}</details>}
    <form id={formId} className="rec-toolbar" aria-label={t("Recognition controls","识别结果工具栏","辨識結果工具列","Herramientas de resultados")} noValidate onSubmit={e=>{e.preventDefault();void saveCorrections()}}>
      <ResultRowButton disabled={working||loading} onClick={()=>setRowAction("add")}/>
      {pending.length>0?<><small>{t("Edited rows","待保存","待儲存","Filas editadas")} · {pending.length}</small>
        <button type="button" disabled={working} onClick={()=>{setDrafts({});setError("")}}>{t("Discard changes","撤销修改","撤銷修改","Descartar cambios")}</button>
        <button type="submit" className="lx-dark" data-save-correction disabled={working}>{t("Save changes","保存修改","儲存修改","Guardar cambios")}</button></>:
      <><label><input type="checkbox" data-select-recognized checked={allSelected} ref={node=>{if(node)node.indeterminate=selected.length>0&&!allSelected}}
        disabled={working||loading||!available.length} onChange={e=>setExcluded(e.target.checked?new Set():new Set(available.map(i=>i.key)))}/>
        {t("Select all matched items","全选已匹配商品","全選已配對商品","Seleccionar productos identificados")}</label>
        {items.length>readyItems.length&&<small>{items.length-readyItems.length} {t("await confirmation","项待确认","項待確認","por confirmar")}</small>}
        <button type="button" className="lx-dark" data-add-all disabled={working||loading||!selected.length} onClick={()=>void add(selected)}>
          {!available.length&&readyItems.length>0?<><Check size={14}/>{t("Added to cart","已加入购物车","已加入購物車","Añadidos al carrito")}</>:<><Plus size={14}/>{t("Add to cart","加入购物车","加入購物車","Añadir al carrito")} ({selected.length})</>}
        </button></>}
    </form>
    <RecognitionTable fillPanel id={resultId} label={t("Recognition results","识别结果","辨識結果","Resultados de extracción")} columns={columns}
      empty={!visible.length ? t("No product lines found in this source.","当前来源尚未识别到商品行。","此來源尚無辨識出的商品列。","No se han encontrado productos en esta fuente.") : undefined}>
    {visible.map(({item,ev})=>{
      const p=d.catalog[item.product];
      const keys=correctionKeys(item.key,doc.lang);
      const override=(key:string)=>typeof edits?.[key]==="string"?String(edits[key]):"";
      const descriptionSource=ev.description?ev:item.evidence.find(e=>e.description&&docs[e.at.tab].lang===doc.lang)??ev;
      const descr=override(keys.description)||(p?catalogDescription(p,doc.lang):descriptionSource.description||ev.quote);
      const english=override(keys.english)||(p?catalogDescription(p,"en"):"");
      const typeOverride=override(keys.category)||p?.category||"";
      const initial={model:item.product,qty:item.qty?.toString()??"",category:typeOverride,description:descr,english};
      const key=draftKey({tab,sheet:sheetNo,item:item.key});
      const session:EditSession=drafts[key]??{item:item.key,tab,sheet:sheetNo,language:doc.lang,initial,values:initial,
        previous:Object.fromEntries(Object.entries(keys).map(([name,k])=>[name,edits?.[k]??null]))};
      const included=inCart(item);
      const anchors={model:ev.at,qty:ev.qtyAt,description:descriptionSource.descriptionAt};
      const conflict=new Set(item.options.map(o=>o.qty)).size>1;
      return <RecognitionEditor key={key} formId={formId} tableId={resultId} columnCount={columns.length} session={session}
        changed={!!drafts[key]} busy={working} saving={saving===key}
        candidates={item.choices} exactProduct={item.manual?session.values.model:item.exactProduct} sourceModel={ev.label} sourceQty={ev.qty}
        onLocate={item.manual?undefined:field=>{
          const target=anchors[field];
          const otherSource=target.tab!==tab||(target.sheet??0)!==sheetNo;
          d.setFocus(otherSource?{...target,resultSource:{tab,sheet:sheetNo}}:{...target});
        }} onChange={change} action={<ResultRowButton item={item} disabled={working||loading||pending.some(s=>s.item===item.key)} onClick={()=>setRowAction(item)}/>}
        selection={<input type="checkbox" data-pick-line={item.key} checked={included||!!(p&&item.qty&&!excluded.has(item.key))}
          disabled={working||loading||included||!p||!item.qty} aria-label={(included?t("In cart","已加入购物车","已加入購物車","En el carrito"):t("Select product","选择商品","選擇商品","Seleccionar producto"))+" "+item.key}
          onChange={e=>selectItem(item.key,e.target.checked)}/>}>
        {conflict && <QuantityComparison item={item} tag={tag} onLocate={d.setFocus} disabled={working || !!drafts[key]}
          onChoose={(qty, at) => void edit("qty:" + item.key, qty, item.options.map(o => o.qty).join(" / "), at)}/>}
      </RecognitionEditor>;
    })}</RecognitionTable>
    </>}</section>
    {rowAction&&<ResultRowDialog inquiry={q.id} tab={tab} sheet={sheetNo} language={doc.lang} action={rowAction} onClose={()=>setRowAction(null)}/>}
    </div></div></div>
    <OrderFooter next={t("Next: choose options","下一步：选配材质","下一步：選配材質","Siguiente: elegir opciones")} disabled={!draft.cart.length||processing||working||!!pending.length} onNext={()=>d.go("options",q.id)}/>
  </div>
}

export function SalesOptions({q}:{q:Inquiry}){
  const d=useDesk(),t=useText(),{draft,update,updateQty,remove}=useOrder(q.id);
  const layout=q.floorPlan;
  const hasFinishes=draft.cart.some(row=>d.catalog[row.product]?.roomMaterial);
  const unitPrice=(id:string)=>layout?.room.priceSource==="pdf" ? d.catalog[id]?.priceCents??null
    : d.workspace.stock[id]?.unit??d.catalog[id]?.priceCents??null;
  function choose(key:string,id:string){
    update(old=>({...old,cart:old.cart.map(r=>r.key===key?{...r,product:id}:r)}));
  }
  return <div className="so-workflow"><OrderSteps step={2} inquiry={q.id} canChoose={!!draft.cart.length}/>
    <div className="so-page"><OrderTitle q={q}/><div className="so-options-grid"><div>
    <Buyers draft={draft} onChange={buyer=>update(old=>({...old,buyer,discountOverride:undefined}))}/>
    <section className="so-panel so-materials"><header><h2>{t("Materials & specifications","选配材质","選配材質","Materiales y especificaciones")}</h2>
      {hasFinishes&&<small>{t("Furniture · demo prices","家具材质 · 演示价","家具材質 · 示範價","Mobiliario · precios de muestra")}</small>}</header>
    {draft.cart.map(row=>{const p=d.catalog[row.product];if(!p)return null;
      const material=p.roomMaterial, lang=locales.indexOf(d.locale), unit=unitPrice(p.id);
      return <article key={row.key} data-finish-family={material?.family}>
        <div><strong>{material?material.names[lang]:productName(p,d.locale)}</strong><small>{p.sku}</small></div>
        {material&&<p>{material.finishes[lang]}{unit!==null && " · "+row.qty+" × "+usd(unit)+" = "+usd(row.qty*unit)}</p>}
        <MaterialChoice product={p} lineKey={row.key} priceFor={layout?unitPrice:undefined} onChange={id=>choose(row.key,id)}/></article>
    })}{!draft.cart.length&&(layout
      ? <button type="button" data-restore-room-items onClick={()=>update(old=>({...old,cart:orderFromLayout(layout).cart}))}>
          {t("Restore items from layout","从布局恢复商品清单","從配置還原商品清單","Recuperar artículos del plano")}</button>
      : <p>{t("Add products in Your order to choose a configuration.","先在订单录入页选择商品，再选配材质。","請先在訂單輸入頁選擇商品，再選配材質。","Añade productos en Tu pedido para elegir una configuración.")}</p>)}</section>
    </div>
    <Cart draft={draft} prices={layout && layout.room.priceSource!=="pdf"?unitPrice:undefined} updateQty={updateQty} remove={remove}/></div></div>
    <OrderFooter next={t("Next: confirm stock","下一步：库存确认","下一步：庫存確認","Siguiente: confirmar stock")} disabled={!draft.cart.length}
      onNext={()=>d.go("verification",q.id)}/></div>
}

export function SalesVerification({q}:{q:Inquiry}){
  const d=useDesk(),t=useText(),{draft,updateQty}=useOrder(q.id);
  const [batch,setBatch]=useState<CheckBatch|null>(null),[updated,setUpdated]=useState<CheckBatch|null>(null),[working,setWorking]=useState(false),[error,setError]=useState("");
  const rows=consolidate(draft.cart),signature=JSON.stringify(rows),inFlight=useRef(false);
  const matches=(b:CheckBatch|null)=>!!b&&b.done===b.total&&JSON.stringify(b.rows.map(r=>({product:r.product,qty:r.qty})))===signature;
  const current=matches(batch)?batch:null, revised=current&&matches(updated)?updated:null;
  const ready=!!current&&!current.rows.some(r=>r.unit==null);
  const orderVersion=JSON.stringify(draft),latest=useRef(orderVersion);
  useEffect(()=>{latest.current=orderVersion;return ()=>{latest.current=""}},[orderVersion]);
  function receive(result:CheckBatch|null){
    setBatch(result);if(!result){setUpdated(null);setError("")}
  }
  async function quote(){
    if(inFlight.current||!current||!ready)return;
    inFlight.current=true;setWorking(true);setError("");
    try{
      const next=await queryRows(d.api,q.projectId!,q.id,rows,true,undefined,()=>latest.current===orderVersion);
      if(latest.current!==orderVersion)return;
      if(next.rows.some(r=>r.unit==null))throw Error(t("A selling price is missing.","有商品售价尚待核验。","有商品售價尚待核驗。","Falta verificar un precio."));
      const comparisons=differences(revised||current,next);
      if(comparisons.length){setUpdated(next);return;}
      d.createQuote(q.id,q.subject,rows,rateFor(draft),next,draft.discountOverride===undefined?draft.buyer:undefined,draft);
    }catch(e){setError((e as Error).message)}finally{inFlight.current=false;setWorking(false)}
  }
  return <div className="so-workflow"><OrderSteps step={3} inquiry={q.id} canChoose={!!draft.cart.length} onQuote={ready&&!working?quote:undefined}/>
    <div className="so-page"><OrderTitle q={q}/><div className="so-options-grid"><div>
    <Verification project={q.projectId!} inquiry={q.id} rows={rows} onReady={receive}/>
    {revised&&<div className="lx-conflict"><b>{t("Review the latest price and stock","请确认最新售价与库存","請確認最新售價與庫存","Revisa precio y stock actualizados")}</b>{differences(current||undefined,revised).map(r=><p key={r.product}>{r.product} · {r.unit!=null?usd(r.unit):"—"} · {t("On hand","在库","在庫","Disponibles")} {r.onHand??"—"}</p>)}</div>}
    {error&&<p role="alert" className="lx-form-error">{error}</p>}</div>
    <Cart draft={draft} verified={!!current} prices={id=>current?(revised??current).rows.find(r=>r.product===id)?.unit??null:q.floorPlan?.room.priceSource==="pdf"?d.catalog[id]?.priceCents??null:d.workspace.stock[id]?.unit??d.catalog[id]?.priceCents??null} updateQty={updateQty} disabled={working}/></div></div>
    <OrderFooter next={revised?t("Accept updates & create quote","采用最新值并生成报价单","採用最新值並產生報價單","Aceptar y cotizar"):t("Generate quotation","生成报价单","產生報價單","Generar cotización")} disabled={!ready} busy={working} busyLabel={t("Verifying quotation…","正在核验报价…","正在核驗報價…","Verificando la cotización…")} onNext={()=>void quote()}/></div>
}
