import { useId, useState } from "react";
import { ChevronDown, Mail } from "lucide-react";
import { useDesk } from "./context";
import { useText, type SupplierAnswer, type SupplierReply, type SupplierThread } from "./model";
import { businessDay } from "./shortages";
import { answeredCount, emptyAnswer, supplierResult } from "./supplierMail";
import { catalogDescription } from "../lib/productText";

type Update = (change: (current: SupplierThread) => SupplierThread) => void;
function ReviewFields({reply, product, apply, close}: {reply:SupplierReply;product:string;apply:(answer:SupplierAnswer)=>void;close:()=>void}) {
  const t=useText(), initial=reply.answers[product] ?? emptyAnswer();
  const [evidence, setEvidence] = useState(initial.evidence), [qty, setQty] = useState(initial.available?.toString() ?? "");
  const [ship, setShip] = useState(initial.ship), [eta, setEta] = useState(initial.eta);
  const [availableOn,setAvailableOn]=useState(initial.availableOn??"");
  const quotes = [...new Set([initial.evidence,...reply.body.split(/\r?\n/).map(s=>s.trim())].filter(Boolean))];
  return <form onSubmit={e=>{e.preventDefault(); if(evidence)apply({availableOn:availableOn.trim(),available:qty===""?null:Number(qty),ship:ship.trim(),eta:eta.trim(),evidence,reviewed:true});}}>
    <label><span>{t("Source passage","引用原文","引用原文","Texto de origen")}</span><select required value={evidence} data-supplier-evidence onChange={e=>setEvidence(e.target.value)}>
      <option value="">{t("Choose the supplier's wording","选择厂家的原句","選擇廠家的原句","Elige el texto original")}</option>{quotes.map(s=><option value={s} key={s}>{s}</option>)}</select></label>
    {evidence && <blockquote>{evidence}</blockquote>}
    <div className="lx-supply-fields">
      <label>{t("Available quantity","厂家可供数","廠家可供數","Cantidad disponible")}<input type="number" min="0" max="9999999" step="1" data-supplier-available value={qty} onChange={e=>setQty(e.target.value)}/></label>
      <label>{t("Expected availability","预计有货日","預計有貨日","Disponibilidad prevista")}<input maxLength={100} value={availableOn} onChange={e=>setAvailableOn(e.target.value)}/></label>
      <label>{t("Earliest ship date","最早发货日","最早出貨日","Primera fecha de envío")}<input maxLength={100} data-supplier-ship value={ship} onChange={e=>setShip(e.target.value)}/></label>
      <label>{t("Estimated arrival","预计到货日","預計到貨日","Entrega estimada")}<input maxLength={100} data-supplier-eta value={eta} onChange={e=>setEta(e.target.value)}/></label>
    </div>
    <div className="lx-supplier-actions"><button type="button" onClick={close}>{t("Cancel","取消","取消","Cancelar")}</button>
      <button className="lx-dark" data-confirm-supplier-answer disabled={!evidence} type="submit">{t("Confirm this line","确认此行","確認此列","Confirmar línea")}</button></div>
  </form>;
}

function ReviewAnswer({thread,product,update,close}: {thread:SupplierThread;product:string;update:Update;close:()=>void}) {
  const t=useText(), latest=supplierResult(thread,product).latest;
  const [id,setId]=useState(thread.replies[latest >= 0 ? latest : thread.replies.length-1].id);
  const reply=thread.replies.find(r=>r.id===id);
  if(!reply)return null;
  return <div className="lx-supplier-review">
    <strong>{product} · {t("Review supplier reply","核对厂家答复","核對廠家答覆","Revisar respuesta")}</strong>
    <label><span>{t("Reply","选择回信","選擇回信","Respuesta")}</span><select data-review-supplier-reply value={id} onChange={e=>setId(e.target.value)}>
      {thread.replies.map((r,i)=><option key={r.id} value={r.id}>#{i+1} · {r.sender} · {r.subject}</option>)}</select></label>
    <ReviewFields key={id} reply={reply} product={product} close={close} apply={answer=>{
      update(v=>({...v,replies:v.replies.map(r=>{
        if(r.id!==id)return r;
        const closedAnswers=r.closedAnswers??(businessDay(r.receivedAt)<businessDay(Date.now())?r.answers:undefined);
        return {...r,closedAnswers,answers:{...r.answers,[product]:answer}};
      })})); close();
    }}/>
  </div>;
}

export function SupplierThreadCard({thread,update,initiallyOpen=true}: {thread:SupplierThread;update:Update;initiallyOpen?:boolean}) {
  const d=useDesk(),t=useText(),bodyId=useId();
  const [open,setOpen]=useState(initiallyOpen),[review,setReview]=useState("");
  const count=answeredCount(thread), total=thread.lines.length, pending=t("Pending","待确认","待確認","Por confirmar");
  const state = !thread.replies.length ? t("Awaiting reply","待厂家回信","待廠家回信","Esperando respuesta")
    : count<total ? (count ? t("Partial reply","部分回复","部分回覆","Respuesta parcial") : t("Needs matching","待关联型号","待關聯型號","Pendiente de asociar"))
    : thread.lines.every(l=>supplierResult(thread,l.product).reviewed) ? t("Reviewed","已核对","已核對","Revisada") : t("Supplier replied","供应商已回复","供應商已回覆","Proveedor respondió");
  return <article className="lx-supplier-mail lx-supplier-thread" data-supplier-thread={thread.to}>
    <button type="button" className="lx-supplier-summary" aria-expanded={open} aria-controls={bodyId} onClick={()=>setOpen(!open)}>
      <Mail size={16}/><strong>{thread.subject}</strong><span>{state} · {count}/{total}</span><ChevronDown size={15}/></button>
    <p className="lx-supplier-receipt">{thread.manufacturer&&<><b>{thread.manufacturer.name}</b> · {thread.manufacturer.id} · </>}{thread.from&&thread.from+" → "}{thread.to} · {thread.delivery==="smtp"
      ?t("Sent via company mailbox","已通过公司邮箱发送","已透過公司信箱寄出","Enviado desde el correo corporativo"):t("Sent in demo","已模拟发送","已模擬寄送","Envío simulado")} · {new Date(thread.sentAt).toLocaleString(d.locale)}</p>
    {open && <div id={bodyId} className="lx-supplier-thread-body">
      <div className="lx-supply-table-wrap" role="region" aria-label={t("Supplier reply by model","各型号回信明细","各型號回信明細","Respuesta por modelo")} tabIndex={0}><table className="lx-supply-table"><thead><tr>
        {[t("Model","型号","型號","Modelo"),t("Requested","询货量","詢貨量","Solicitado"),t("Available","厂家可供","廠家可供","Disponible"),
          t("Earliest shipment","最早发货","最早出貨","Primer envío"),t("Estimated arrival","预计到货","預計到貨","Entrega estimada"),t("Status","状态","狀態","Estado")].map(s=><th scope="col" key={s}>{s}</th>)}
      </tr></thead><tbody>{thread.lines.map(l=>{
        const a=supplierResult(thread,l.product), linked=a.latest>=0;
        const gap=l.needed-l.onHand, remaining=a.available===null?0:Math.max(0,gap-a.available);
        const status=linked?(a.reviewed?t("Reviewed","已核对","已核對","Revisado"):t("Replied","已回复","已回覆","Respondido")):thread.replies.length&&!count?t("Match reply","关联回信","關聯回信","Asociar respuesta"):t("Awaiting reply","待回复","待回覆","Sin respuesta");
        const product=d.catalog[l.product];
        return <tr key={l.product} data-supplier-result={l.product} data-reply-state={linked?(a.reviewed?"confirmed":"review"):"waiting"}><th scope="row">{product?.sku||l.product}{product&&<small>{catalogDescription(product,d.locale)}</small>}</th><td>{gap}</td>
          <td>{a.available??(linked?pending:"—")}{a.availableOn&&<small>{t("Expected availability","预计有货","預計有貨","Disponibilidad prevista")} {a.availableOn}</small>}{remaining>0&&<small>{t(remaining+" still needed","还差 "+remaining+" 件","還差 "+remaining+" 件","Faltan "+remaining)}</small>}</td><td>{a.ship||"—"}</td><td>{a.eta||"—"}</td>
          <td>{thread.replies.length?<button type="button" className="lx-supplier-review-link" title={t("Review or link a reply","核对或关联回信","核對或關聯回信","Revisar o asociar una respuesta")}
            onClick={()=>setReview(l.product)}>{status}</button>:status}</td></tr>;
      })}</tbody></table></div>
      {review && <ReviewAnswer key={review} thread={thread} product={review} update={update} close={()=>setReview("")}/>}
      <details className="lx-supplier-original"><summary>{t("Sent email","查看已发邮件","查看已寄郵件","Ver correo enviado")}</summary><p>{thread.body}</p></details>
      {thread.replies.map((r,i)=><details className="lx-supplier-original" key={r.id}><summary>{t("Original reply","回信原文","回信原文","Respuesta original")} #{i+1} · {r.sender} · {new Date(r.receivedAt).toLocaleString(d.locale)}</summary><b>{r.subject}</b><p>{r.body}</p></details>)}
    </div>}
  </article>;
}

export function StoredSupplierThread({mailId,initiallyOpen}: {mailId:string;initiallyOpen?:boolean}) {
  const d=useDesk(),thread=d.data.supplierThreads?.[mailId];
  if(!thread)return null;
  return <SupplierThreadCard thread={thread} initiallyOpen={initiallyOpen} update={change=>d.setData(prev=>{
    const existing=prev.supplierThreads?.[mailId]; if(!existing)return prev;
    return {...prev,supplierThreads:{...prev.supplierThreads,[mailId]:change(existing)}};
  })}/>;
}
