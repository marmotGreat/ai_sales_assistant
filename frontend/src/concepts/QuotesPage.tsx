import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronRight, Copy, Eye, FileText, Send, X } from "lucide-react";
import { StepBack } from "./StepBack";
import { uid, usd, type CartRow } from "../lib/model";
import { useDesk } from "./context";
import { labels, langNames, locales, quoteProjectId, useText, type CheckBatch, type DemoQuote, type MailMessage, type QuoteReplyDraft, type SourceLang, type ThreadData } from "./model";
import { quoteBreakdown, quoteReply } from "./quoteReply";
import { buyerTypes, consolidate, orderFromQuote, priceDraft, quoteTotal, withQuantity } from "./ordering";
import { Cart, OrderSteps } from "./OrderParts";
import { LoadingState } from "./LoadingState";
import { QuoteAttachmentCard, quoteFields, useQuotePdf } from "./QuoteAttachment";
import { ProjectSelect } from "./Tools";
import {CustomerDeliveryStatus} from "./CustomerDeliveryStatus";
import { differences, queryRows } from "./Verification";
function checkedQuote(quote:DemoQuote,check:CheckBatch):DemoQuote{
  const rows=check.rows.map(({product,qty,unit})=>({product,qty,unit:unit!}));
  return {...quote,rows,verification:check,needsCheck:false,total:quoteTotal(rows,quote.discount)};
}
function Invoice({quote}:{quote:DemoQuote}){
  const t=useText(),{catalog,locale}=useDesk();
  const {lines,categories,subtotal}=quoteBreakdown(quote,locale,catalog);
  return <article className="lx-invoice"><div className="lx-section-head">
    <h2>{t("Quotation","商品报价单","商品報價單","Cotización")}</h2><b>AI Sales Agent</b></div>
    <div className="lx-invoice-scroll"><table className="lx-invoice-lines"><thead><tr>
      <th>{t("Product Name","商品名","商品名","Producto")}</th><th>{t("Description","描述","描述","Descripción")}</th>
      <th>{t("Model ID","Model ID","Model ID","ID de modelo")}</th><th>{t("Qty","数量","數量","Cant.")}</th>
      <th>{t("Unit Price","单价","單價","Precio unitario")}</th><th>{t("Net Amount","折后金额","折後金額","Importe neto")}</th>
    </tr></thead><tbody>{lines.map(row=>{
      const product=catalog[row.product];
      return <tr data-invoice-product={row.product} key={row.product}>
        <td>{row.name||product?.name||"—"}</td><td>{(row.description??product?.detail)||"—"}</td>
        <td>{row.modelId}</td><td>{row.qty}</td>
        <td>{usd(row.unit)}</td><td>{usd(row.net)}<small>{t("Before discount","折前","折前","Antes del descuento")} {usd(row.gross)}</small></td></tr>;
    })}</tbody></table></div>
    {!!categories.length&&<section className="lx-invoice-categories"><h3>{t("Category totals after discount","各品类折后合计","各品類折後合計","Totales por categoría con descuento")}</h3>
      <dl>{categories.map(({key,label,amount})=><div key={key}><dt>{label}</dt><dd>{usd(amount)}</dd></div>)}</dl></section>}
    <dl className="lx-invoice-pricing">
      <div><dt>{t("Subtotal before discount","折前商品合计","折前商品合計","Subtotal antes del descuento")}</dt><dd>{usd(subtotal)}</dd></div>
      <div><dt>{quote.buyer&&t(...buyerTypes[quote.buyer].label)+" · "}{t("Discount","折扣","折扣","Descuento")} {quote.discount}%</dt><dd>{usd(quote.total-subtotal)}</dd></div>
    </dl>
    <div className="lx-invoice-total"><span>{t("Merchandise total","商品合计","商品合計","Total de productos")} (USD)</span><strong>{usd(quote.total)}</strong></div>
    <small>{t("Freight quoted separately.","运费另计。","運費另計。","El flete se cotiza por separado.")}</small></article>;
}

const emailAddress=/^[^\s@<>,;]+@[^\s@<>,;]+$/;
function replyContact(thread:ThreadData|null,company:string,pinned?:string){
  const own=[thread?.mailbox,company].filter(Boolean).map(v=>v!.toLowerCase());
  const incoming=(thread?.messages??[]).filter(m=>m.direction==="in").reverse();
  const contacts=incoming.map(m=>{
    const raw=m.sender.trim(),address=raw.match(/<([^<>]+)>$/)?.[1]??raw;
    const to=emailAddress.test(address)&&!own.includes(address.toLowerCase())?address:"";
    return {parent:m.mid,to};
  });
  return contacts.find(m=>m.parent===pinned)??contacts.find(m=>!!m.to)??contacts.find(m=>m.parent===thread?.root);
}
function QuoteDetail({saved}:{saved:DemoQuote}){
  const d=useDesk(),t=useText(),source=d.list.find(i=>i.id===saved.parent),sales=!!source&&(d.variant==="queue"||!!saved.order||!!source.floorPlan);
  const revision=JSON.stringify([saved.id,saved.parent,saved.projectId,saved.sent,saved.needsCheck,saved.discount,saved.buyer,saved.rows,saved.verification?.id]);
  const [review,setReview]=useState<{revision:string;check:CheckBatch}|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[retry,setRetry]=useState(0);
  const sending=useRef(false),latest=useRef(revision);
  latest.current=revision;
  useEffect(()=>()=>{latest.current=""},[]);
  const pending=review?.revision===revision&&!saved.sent?review.check:undefined;
  const quote=useMemo(()=>pending?checkedQuote(saved,pending):saved,[saved,pending]);
  const {api,setData}=d,project=quoteProjectId(saved,d.workspace.assignments)||d.project.id;
  const empty=!saved.rows.length;
  const [thread,setThread]=useState<ThreadData|null>(null);
  const [contactError,setContactError]=useState(""),[contactRetry,setContactRetry]=useState(0);
  useEffect(()=>{
    if(!source)return;
    let active=true;
    api<ThreadData>("conversation",undefined,"&inquiry="+encodeURIComponent(source.id)).then(value=>{
      if(active){setThread(value);setContactError("")}
    }).catch(e=>{if(active)setContactError(e.message)});
    return ()=>{active=false};
  },[api,source?.id,contactRetry]);
  const draft=d.data.quoteReplies?.[saved.id];
  const company=d.workspace.supplierSender||"";
  const sender=company||d.scenario?.inbox?.address||thread?.mailbox||"";
  const sentMessage=quote.sent?thread?.messages.find(m=>m.snapshot?.id===saved.id):undefined;
  const contact=replyContact(thread,company,sentMessage?.parent||draft?.parent);
  const recipient=quote.recipient??sentMessage?.snapshot?.recipient??(contact?.to||draft?.to||"");
  const validRecipient=emailAddress.test(recipient.trim())&&![company,thread?.mailbox].some(v=>v&&v.toLowerCase()===recipient.trim().toLowerCase());
  const language=quote.sent ? sentMessage?.snapshot?.replyLanguage??quote.sentLanguage??draft?.language??source?.lang??"en" : draft?.language??"en";
  const companyDelivery=!!(d.scenario?.live||company);
  const bodyFor=(value:DemoQuote)=>draft?.bodies?.[language]??(source?quoteReply(source,value,language,d.catalog):"");
  const body=quote.sent?quote.outgoing??sentMessage?.body??"":bodyFor(quote);
  function changeDraft(patch:Partial<QuoteReplyDraft>,text?:string|null){
    if(saved.sent||sending.current)return;
    setData(prev=>{
      const last=prev.quoteReplies?.[saved.id];
      const next={...last,parent:contact?.parent??last?.parent,...patch};
      if(text!==undefined){
        next.bodies={...last?.bodies};
        if(text===null)delete next.bodies[language];
        else next.bodies[language]=text;
      }
      return {...prev,quoteReplies:{...prev.quoteReplies,[saved.id]:next}};
    });
  }
  const recheck=saved.needsCheck&&!saved.sent&&!empty?JSON.stringify(consolidate(saved.rows)):null;
  const file=useQuotePdf(!empty&&!recheck?source?.id:undefined,quote.id,quote.sent?undefined:quote);
  const localPreview=useRef<HTMLDialogElement>(null);
  const missingPrice=t("A selling price is missing. Recheck before issuing this quotation.","有商品缺少售价，请重新核验后再出具报价。","有商品缺少售價，請重新核驗後再出具報價。","Falta un precio de venta. Verifica antes de emitir la cotización.");

  useEffect(()=>{
    if(!recheck)return;
    let active=true;
    setError("");
    // Several keystrokes in the same quantity field need only one ledger check.
    const timer=window.setTimeout(async()=>{
      try{
        const check=await queryRows(api,project,saved.parent,JSON.parse(recheck) as CartRow[],true,undefined,()=>active);
        if(!active)return;
        if(check.rows.some(r=>r.unit==null))throw Error(missingPrice);
        setData(prev=>({...prev,quotes:prev.quotes.map(q=>
          q.id===saved.id&&q.needsCheck&&!q.sent&&JSON.stringify(consolidate(q.rows))===recheck?checkedQuote(q,check):q)}));
      }catch(e){if(active)setError((e as Error).message)}
    },220);
    return ()=>{active=false;clearTimeout(timer)};
  },[api,setData,project,saved.id,saved.parent,recheck,retry,missingPrice]);

  function editQuantity(key:string,qty:number){
    if(sending.current)return;
    const fork=!!saved.sent,id=fork?"Q-"+uid().slice(0,8).toUpperCase():saved.id,now=Date.now();
    setReview(null);setError("");
    setData(prev=>{
      const original=prev.quotes.find(q=>q.id===saved.id);
      if(!original||!!original.sent!==fork)return prev;
      const base=orderFromQuote(original),line=base.cart.find(r=>r.key===key);
      if(!line||line.qty===qty)return prev;
      const order={...withQuantity(base,key,qty),quoteId:id};
      const revised:DemoQuote={...priceDraft(original,order,d.catalog),id,projectId:project,
        created:fork?now:original.created,generatedAt:fork?now:original.generatedAt,revisedFrom:fork?original.id:original.revisedFrom,
        sent:false,sentAt:undefined,version:undefined,outgoing:undefined,recipient:undefined,sentLanguage:undefined};
      const quotes=fork?[revised,...prev.quotes]:prev.quotes.map(q=>q.id===id?revised:q);
      const history=fork?{...prev.history,[saved.parent]:[...(prev.history[saved.parent]??[]),
        {when:now,actor:"Alex Morgan",action:"draft" as const,before:original.id,after:id}]}:prev.history;
      return {...prev,orders:{...prev.orders,[saved.parent]:order},quotes,history};
    });
    if(fork)d.openQuote(id);
  }

  async function send(){
    if(!source||saved.sent||saved.needsCheck||empty||sending.current||!thread||!validRecipient||!body.trim())return;
    sending.current=true;setBusy(true);setError("");
    try{
      const next=await queryRows(api,project,saved.parent,quote.rows,true);
      if(latest.current!==revision)return;
      if(next.rows.some(r=>r.unit==null))throw Error(missingPrice);
      const baseline=pending??saved.verification;
      const changed=baseline?differences(baseline,next).length:next.rows.some(r=>saved.rows.find(x=>x.product===r.product)?.unit!==r.unit);
      if(changed){setReview({revision,check:next});return}
      const verified=checkedQuote(quote,next);
      const out=await api<MailMessage>("record-outgoing",{inquiry:saved.parent,quote:{...quoteFields(verified),replyLanguage:language},body:bodyFor(verified),job:next.id,
        parent:contact?.parent,to:recipient.trim(),from:companyDelivery?sender:undefined,delivery:companyDelivery?"smtp":"simulated"});
      const snap=out.snapshot;
      // A retry can return the snapshot already sent from another tab.
      const matches=!snap||(snap.discount===verified.discount&&snap.rows.length===verified.rows.length&&
        snap.rows.every(row=>verified.rows.some(v=>v.product===row.product&&v.qty===row.qty&&v.unit===row.unit)));
      const sent:DemoQuote={...verified,sent:true,outgoing:out.body,recipient:snap?.recipient??recipient.trim(),sentLanguage:snap?.replyLanguage??language,sentAt:out.stamp,version:snap?.version,
        order:matches?verified.order:undefined,verification:matches?next:undefined,buyer:snap&&"buyer" in snap?snap.buyer??undefined:verified.buyer,
        rows:snap?.rows??verified.rows,total:snap?.total??verified.total,discount:snap?.discount??verified.discount};
      setData(prev=>({...prev,quotes:prev.quotes.map(q=>q.id===saved.id?sent:q),history:{...prev.history,[saved.parent]:[...(prev.history[saved.parent]||[]),
        {when:out.stamp,actor:"Alex Morgan",action:"send",before:saved.id+" · "+usd(saved.total),after:out.body}]}}));
      setReview(null);
    }catch(e){setError((e as Error).message);if(d.scenario?.live)await d.refresh().catch(()=>{})}finally{sending.current=false;setBusy(false)}
  }
  const loadingPdf=!!file.request&&!file.ready&&!file.error;
  const previewLabel=<><Eye size={15} aria-hidden="true"/>{file.error?t("Retry preview","重试预览","重試預覽","Reintentar vista previa"):t("Preview","预览","預覽","Vista previa")}</>;
  const actions=<div className="so-quote-actions lx-print-hide" role="group" aria-label={t("Quotation actions","报价单操作","報價單操作","Acciones de la cotización")}>
    {file.ready
      ? <a href={file.ready.url} target="_blank" rel="noopener noreferrer" data-preview-pdf>{previewLabel}</a>
      : <button type="button" className="lx-dark" disabled={empty||!!recheck||loadingPdf} aria-busy={loadingPdf||!!recheck}
          onClick={source?file.retry:()=>localPreview.current?.showModal()}>{previewLabel}</button>}
    <button type="button" disabled={empty} onClick={()=>d.addRows(quote.rows,quote.name,project,quote.discount).catch(e=>d.announce(e.message))}><Copy size={14}/>{t("Reorder","复购","再次訂購","Repetir pedido")}</button>
  </div>;
  return <>{sales&&<OrderSteps step={4} inquiry={saved.parent}/>}<div className="lx-tool-page">
    <div className="lx-page-head"><div><StepBack className="lx-back lx-print-hide"/><h1>{quote.name}</h1><small>{quote.id} · {d.workspace.projects.find(p=>p.id===project)?.name}</small>
      {quote.revisedFrom&&<button type="button" className="lx-back lx-print-hide" onClick={()=>d.openQuote(quote.revisedFrom!)}>
        {t("Revised from","修订自","修訂自","Revisión de")} {quote.revisedFrom}<ArrowUpRight size={13}/></button>}</div>
      <button onClick={()=>d.openQuote("")}>{t("Show all","查看项目报价","查看專案報價","Ver todas")}</button></div>
    <div className="so-options-grid so-quote-grid"><div className="lx-quote-detail">
      <Invoice quote={quote}/>
      {empty&&<p>{t("Choose products in Order entry to prepare the quotation.","请先在订单录入页选择商品，再生成报价单。","請先在訂單輸入頁選擇商品，再產生報價單。","Elige productos en el pedido para preparar la cotización.")}</p>}
      {source&&!empty&&<section className="lx-reply"><div className="lx-section-head"><h2>{quote.sent?t("Sent reply","已发给客户的回复","已寄給客戶的回覆","Respuesta enviada"):t("Reply draft","回复草稿","回覆草稿","Borrador")}</h2>
        </div>
        <div className="lx-quote-envelope">
          <label>{t("From","发件人","寄件人","De")}<span data-quote-from>{(quote.sent&&sentMessage?.sender)||sender||"—"}</span></label>
          <label>{t("To","收件人","收件人","Para")}{quote.sent?<span data-quote-to>{recipient||"—"}</span>
            :<input data-quote-to type="email" required maxLength={254} value={recipient} readOnly={!!contact?.to} disabled={busy||!thread}
              placeholder={t("Customer email address","填写客户邮箱","填寫客戶信箱","Correo del cliente")} onChange={e=>changeDraft({to:e.target.value})}/>}</label>
          {!quote.sent&&<label>{t("Reply language","回复语言","回覆語言","Idioma de respuesta")}<select data-reply-language disabled={busy} value={language}
            onChange={e=>changeDraft({language:e.target.value as SourceLang})}>{locales.map(lang=><option key={lang} value={lang}>{langNames[lang]}</option>)}</select></label>}
        </div>
        {contactError&&<p role="alert">{contactError} <button onClick={()=>setContactRetry(n=>n+1)}>{t("Retry","重试","重試","Reintentar")}</button></p>}
        {quote.sent?<pre>{body}</pre>:<label className="lx-quote-body">{t("Message","邮件正文","郵件內文","Mensaje")}
          <textarea data-quote-body rows={16} maxLength={60000} lang={language} disabled={busy||!thread} value={body} onChange={e=>changeDraft({},e.target.value)}/></label>}
        {!quote.sent&&draft?.bodies?.[language]!==undefined&&<button type="button" className="lx-back" disabled={busy||!thread} onClick={()=>changeDraft({},null)}>
          {t("Restore quotation draft","恢复报价草稿","還原報價草稿","Restaurar borrador de cotización")}</button>}
        {!recheck?<QuoteAttachmentCard id={quote.id} file={file}/>
          :!error&&<LoadingState>{t("Checking updated quantities…","正在按新数量核验售价与库存…","正在按新數量核驗售價與庫存…","Verificando las nuevas cantidades…")}</LoadingState>}
        {pending&&<div className="lx-conflict"><b>{t("Review refreshed values","请确认最新值","請確認最新值","Revisar valores actualizados")}</b>
          {pending.rows.map(r=><p key={r.product}>{r.product} · {usd(saved.rows.find(x=>x.product===r.product)?.unit??0)} → {usd(r.unit??0)} · {saved.verification?.rows.find(x=>x.product===r.product)?.onHand??"—"} → {r.onHand??"—"}</p>)}</div>}
        <CustomerDeliveryStatus inquiry={saved.parent} id={quote.id}/>
        {!quote.sent&&<button className="lx-dark" data-send-quote aria-busy={busy} disabled={busy||!!recheck||!thread||!validRecipient||!body.trim()||(companyDelivery&&!sender)} onClick={()=>void send()}><Send size={14}/>
          {companyDelivery?t("Verify and send email","校验并发送邮件","校驗並寄送郵件","Verificar y enviar correo"):t("Verify and simulate email","校验并发送邮件（模拟）","校驗並寄送郵件（模擬）","Verificar y simular envío")}</button>}
      </section>}
      {error&&<p className="lx-form-error" role="alert">{error} {recheck&&<button type="button" onClick={()=>setRetry(i=>i+1)}>{t("Retry","重新核验","重新核驗","Reintentar")}</button>}</p>}
    </div><Cart draft={orderFromQuote(quote)} verified={!recheck} afterCart={actions}
      prices={id=>quote.rows.find(row=>row.product===id)?.unit??null} updateQty={editQuantity} disabled={busy} defer={quote.sent}
      note={quote.sent&&t("Editing a quantity creates a new quotation draft.","修改数量会生成一份新的报价草稿。","修改數量會產生一份新的報價草稿。","Editar la cantidad crea un nuevo borrador.")}/>
    </div></div>
    {!source&&<dialog ref={localPreview} className="so-file-dialog" aria-label={t("Quotation preview","报价单预览","報價單預覽","Vista previa de la cotización")}
      onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}}><div>
      <header><h2>{quote.name}</h2><button type="button" aria-label={t("Close","关闭","關閉","Cerrar")} onClick={()=>localPreview.current?.close()}><X size={16}/></button></header>
      <p>{quote.id}</p><Invoice quote={quote}/></div></dialog>}</>;
}

export function QuotesPage({projectFilter}:{projectFilter:string}){
  const d=useDesk(),t=useText(),saved=d.data.quotes.find(q=>q.id===d.activeQuote);
  if(saved)return <QuoteDetail key={saved.id} saved={saved}/>;
  const quotes=d.data.quotes.filter(q=>!projectFilter||quoteProjectId(q,d.workspace.assignments)===projectFilter);
  return <div className="lx-tool-page"><div className="lx-page-head"><div>
    <StepBack className="lx-back"/>
    <h1>{t(...labels.quotes)}</h1></div></div>
    <ProjectSelect projectFilter={projectFilter}/><div className="lx-quote-list">{quotes.map(q=><button key={q.id} onClick={()=>d.openQuote(q.id)}>
      <FileText size={16}/><span><b>{q.name}</b><small>{q.id}</small></span><strong>{usd(q.total)}</strong><ChevronRight size={15}/></button>)}
      {!quotes.length&&<p>{t("No saved quotations.","暂无报价记录。","暫無報價記錄。","No hay cotizaciones guardadas.")}</p>}</div></div>;
}
