import { useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, CornerUpLeft, Link2, Mail, Upload } from "lucide-react";
import {uid,usd} from "../lib/model";
import { useDesk } from "./context";
import { useText, type Inquiry, type MailMessage, type SourceFocus, type ThreadData } from "./model";
import { submitForApproval, awaitingApproval } from "./EmailApprovals";
import { Original, Tabs } from "./Review";
import { QuoteAttachment } from "./QuoteAttachment";
import {SenderAddress} from "./SenderAddress";
import {CustomerDeliveryStatus} from "./CustomerDeliveryStatus";
import { fileBytes, type Demand } from "./sources";
import { appendSupplierReply, referencedThread, replyFromFile, type SupplierMailSource } from "./supplierMail";

function useMailLabels(){
  const t=useText();
  return {original:t("Original inquiry","初次询价","首次詢價","Consulta inicial"),question:t("Question to customer","上次询问","上次詢問","Pregunta al cliente"),
    quote:t("Quotation","报价","報價","Cotización"),reply:t("Customer reply","客户回复","客戶回覆","Respuesta del cliente")};
}
export function MailThread({q,items}:{q:Inquiry;items:Demand[]}){
  const d=useDesk(),t=useText(),labels=useMailLabels();
  const [thread,setThread]=useState<ThreadData|null>(null),[selected,select]=useState(""),[form,setForm]=useState<""|"question"|"reply">("");
  const [body,setBody]=useState(""),[mode,setMode]=useState("headers"),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [requestId,setRequestId]=useState(uid);
  const sender=d.workspace.supplierSender, senderUnavailable=d.scenario?.live&&!sender;
  const [recipient,setRecipient]=useState(q.sender.includes("@")?q.sender:"");
  const [pick,setPick]=useState(""),[qty,setQty]=useState(""),[sentence,setSentence]=useState(""),[focus,setFocus]=useState<SourceFocus>({tab:0,anchor:""});
  const fetchThread=useCallback(async()=>{const data=await d.api<ThreadData>("conversation",undefined,"&inquiry="+encodeURIComponent(q.id));setThread(data);},[d.api,q.id]);
  useEffect(()=>{void fetchThread().catch(e=>setError(e.message))},[fetchThread,d.scenario?.mail?.revision]);
  const msg=thread?.messages.find(m=>m.mid===selected)||thread?.messages.at(-1);
  const parent=thread?.messages.find(m=>m.mid===msg?.parent),sku=pick||items[0]?.key||"";
  useEffect(()=>{setFocus({tab:0,anchor:""});setSentence("");setQty("");},[msg?.mid]);
  async function submit(){if(!msg||!body.trim()||senderUnavailable)return;
    setBusy(true);setError("");try{
    const draftPayload={inquiry:q.id,parent:msg.mid,text:body,body,mode,requestId,to:recipient,from:d.scenario?.live?sender:undefined};
    if(d.scenario?.sharedDemo){
      await d.api("submit-email",{kind:"question",draft:draftPayload});
      setForm("");setBody("");d.announce(t(...awaitingApproval));return;
    }
    const result=await d.api<MailMessage>(form==="reply"?"reply-demo":"ask-customer",draftPayload);
    setForm("");setBody("");if(!result.inquiry){d.go("inbox");return;}await fetchThread();select(result.mid);await d.refresh();
  }catch(e){setError((e as Error).message);if(d.scenario?.live)await d.refresh().catch(()=>{})}finally{setBusy(false)}}
  async function apply(){if(!msg)return;setBusy(true);setError("");try{
    await d.api("apply-answer",{inquiry:q.id,mid:msg.mid,sku,qty:Number(qty),excerpt:sentence,before:String(items.find(i=>i.key===sku)?.qty??"")});
    await Promise.all([d.refresh(),fetchThread()]);
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  const replySource:Inquiry|null=msg&&msg.docs.length?{...q,docs:[{kind:"text",name:"",lang:q.lang,text:msg.body},...msg.docs],subject:msg.subject,sender:msg.sender}:null;
  return <section className="lx-correspond" data-mail-thread><div className="lx-section-head"><h2><Mail size={18}/> {t("Correspondence","往来邮件","往來郵件","Correspondencia")}</h2><small>{thread?.mailbox}</small></div>
    {thread&&msg&&<><div className="lx-thread-grid"><div className="lx-thread-list">{thread.messages.map(m=><button key={m.mid} data-mail-kind={m.kind} aria-pressed={m.mid===msg.mid} onClick={()=>{select(m.mid);setForm("")}}>{m.direction==="in"?<ArrowDownLeft size={15}/>:<ArrowUpRight size={15}/>}<span><b>{labels[m.kind]} {m.snapshot&&"v"+m.snapshot.version}</b><small>{m.body.split("\n").find(Boolean)?.slice(0,65)}</small></span></button>)}</div>
    <article className="lx-message"><small>{new Date(msg.stamp).toLocaleString(d.locale)} · {msg.sender}</small><h3>{msg.subject}</h3>
    {parent&&<button data-mail-parent className="lx-thread-parent" onClick={()=>{select(parent.mid);setForm("")}}><CornerUpLeft size={14}/>{t("In reply to","回复的是","回覆的是","En respuesta a")} · {labels[parent.kind]} {parent.snapshot&&parent.snapshot.id+" v"+parent.snapshot.version}</button>}
    {replySource?<><Tabs q={replySource} active={focus.tab} onChange={tab=>setFocus({tab,anchor:""})}/><Original q={replySource} focus={focus} onSheet={sheet=>setFocus({...focus,sheet})}/></>:<p className="lx-message-body">{msg.body}</p>}
    {msg.snapshot&&<div className="lx-quote-reference"><b>{msg.snapshot.id} · v{msg.snapshot.version} · {usd(msg.snapshot.total)}</b>{msg.snapshot.rows.map(r=><small key={r.product}>{r.product} × {r.qty} · {usd(r.unit)}</small>)}</div>}
    {msg.kind==="quote"&&msg.snapshot&&<QuoteAttachment inquiry={q.id} id={msg.snapshot.id}/>}
    {msg.kind==="reply"&&<small>{msg.method==="manual"?t("Linked manually","手动关联","手動關聯","Vinculado manualmente"):msg.method}</small>}
    {thread.answers.filter(a=>a.mid===msg.mid).map(a=><p key={a.sku}>✓ {a.sku} × {a.qty} · {a.excerpt}</p>)}
    {msg.kind==="reply"&&items.length>0&&<details className="lx-mail-amend"><summary>{t("Apply a quantity from this reply","采用回复中的数量","採用回覆中的數量","Aplicar una cantidad")}</summary><div><select aria-label="Reply product" value={sku} onChange={e=>setPick(e.target.value)}>{items.map(i=><option key={i.key}>{i.key}</option>)}</select>
    <select aria-label="Reply evidence" value={sentence} onChange={e=>setSentence(e.target.value)}><option value="">{t("Select original sentence","选择原句","選擇原句","Elegir texto original")}</option>{msg.body.split(/\r?\n/).filter(s=>s.trim()).map((s,i)=><option key={i} value={s}>{s}</option>)}</select>
    <input aria-label="Reply quantity" type="number" min="1" placeholder={t("Quantity","数量","數量","Cantidad")} value={qty} onChange={e=>setQty(e.target.value)}/><button disabled={busy||!qty||!sentence} onClick={apply}>{t("Apply","采用","採用","Aplicar")}</button></div></details>}</article></div>
    <CustomerDeliveryStatus inquiry={q.id}/>
    <div className="lx-thread-actions"><button data-ask onClick={()=>{setRequestId(uid());setForm("question");setBody("")}}>{t("Ask customer","询问客户","詢問客戶","Preguntar al cliente")}</button>{!d.scenario?.live&&<button data-sim-reply onClick={()=>{setForm("reply");setBody("")}}>{t("Simulate customer reply","模拟客户回复","模擬客戶回覆","Simular respuesta del cliente")}</button>}</div>
    {form&&<form className="lx-thread-compose" onSubmit={e=>{e.preventDefault();void submit()}}><label>{form==="reply"?labels.reply:labels.question}<textarea autoFocus required data-mail-body rows={3} value={body} onChange={e=>setBody(e.target.value)}/></label>
    {form==="reply"&&<select aria-label="Mail headers" value={mode} onChange={e=>setMode(e.target.value)}><option value="headers">In-Reply-To</option><option value="references">References</option><option value="none">{t("No thread headers","无关联邮件头","無關聯郵件標頭","Sin cabeceras de hilo")}</option></select>}
    {d.scenario?.live&&<p className="lx-supplier-from">{t("From","发件人","寄件人","De")} <SenderAddress address={sender}/></p>}
    {d.scenario?.live&&<label>{t("Customer email","客户收件邮箱","客戶收件信箱","Correo del cliente")}<input type="email" required value={recipient} onChange={e=>setRecipient(e.target.value)}/></label>}
    <button className="lx-dark" data-record-mail disabled={busy||!body.trim()||senderUnavailable}>{d.scenario?.sharedDemo?t(...submitForApproval):d.scenario?.live?t("Send to customer","发送给客户","寄送給客戶","Enviar al cliente"):t("Record in demo","记录到演示邮箱","記錄至示範信箱","Registrar en la demo")}</button></form>}</>}
    {error&&<p role="alert">{error}</p>}</section>
}

export function InboundReplies(){
  const d=useDesk(),t=useText(),labels=useMailLabels(),[pending,setPending]=useState<MailMessage[]>([]),[picked,setPicked]=useState(""),[target,setTarget]=useState(""),[thread,setThread]=useState<ThreadData|null>(null),[parent,setParent]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const reload=useCallback(async()=>{setPending((await d.api<{messages:MailMessage[]}>("unlinked")).messages)},[d.api]);
  useEffect(()=>{void reload().catch(e=>setError(e.message))},[reload,d.scenario?.mail?.revision]);
  useEffect(()=>{let alive=true;setThread(null);setParent("");if(target)d.api<ThreadData>("conversation",undefined,"&inquiry="+encodeURIComponent(target)).then(x=>{if(alive){setThread(x);setParent(x.root)}}).catch(e=>setError(e.message));return ()=>{alive=false}},[d.api,target]);
  const msg=pending.find(m=>m.mid===picked)||pending[0];
  async function receive(file:File){
    setBusy(true);setError("");
    try{
      if(file.size>8_000_000)throw Error(t("Maximum 8 MB","文件上限 8 MB","檔案上限 8 MB","Máximo 8 MB"));
      const payload={bytes:await fileBytes(file)}, threads=d.data.supplierThreads??{};
      if(Object.keys(threads).length){
        const source=await d.api<SupplierMailSource>("read-supplier-eml",payload);
        const duplicate=Object.entries(threads).find(([,s])=>s.replies.some(r=>r.id===source.mid));
        if(duplicate){d.go("suppliers",source.mid);return;}
        const id=referencedThread(source.reply_to?{...source,refs:[]}:source,threads);
        if(id){
          const reply=replyFromFile(source,threads[id],d.catalog);
          d.setData(prev=>{
            const current=prev.supplierThreads?.[id];
            return current?{...prev,supplierThreads:{...prev.supplierThreads,[id]:appendSupplierReply(current,reply)}}:prev;
          });
          d.go("suppliers",source.mid);return;
        }
      }
      const m=await d.api<MailMessage>("receive-eml",payload);
      if(m.inquiry){d.go("review",m.inquiry);return;}
      setPicked(m.mid);await reload();
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  async function link(){if(!msg||!target||!parent)return;setBusy(true);try{await d.api("link-message",{mid:msg.mid,inquiry:target,parent});await d.refresh();d.go("review",target);}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  return <section className="lx-inbound-replies"><div className="lx-section-head"><h2>{t("Unlinked replies","待关联回复","待關聯回覆","Respuestas sin vincular")} <small>{pending.length}</small></h2><label className="lx-file-button"><Upload size={14}/>{t("Import reply (.eml)","导入回复 .eml","匯入回覆 .eml","Importar respuesta .eml")}<input type="file" accept=".eml,message/rfc822" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void receive(f)}}/></label></div>
    {msg&&<div className="lx-unlinked-form"><select aria-label="Unlinked reply" value={msg.mid} onChange={e=>setPicked(e.target.value)}>{pending.map(m=><option value={m.mid} key={m.mid}>{m.subject} · {m.sender}</option>)}</select><p className="lx-message-body">{msg.body}</p><label>{t("Project / inquiry","项目 / 询价","專案 / 詢價","Proyecto / consulta")}<select data-link-inquiry value={target} onChange={e=>setTarget(e.target.value)}><option value="">—</option>{d.list.filter(q=>q.projectId).map(q=><option key={q.id} value={q.id}>{q.project} / {q.subject}</option>)}</select></label>
    {thread&&<label>{t("Previous message","之前的问题或报价","先前的問題或報價","Mensaje anterior")}<select data-link-parent value={parent} onChange={e=>setParent(e.target.value)}>{thread.messages.map(m=><option key={m.mid} value={m.mid}>{labels[m.kind]} · {m.snapshot?.id||m.body.slice(0,55)}</option>)}</select></label>}
    <button className="lx-dark" disabled={busy||!parent} data-link-message onClick={link}><Link2 size={14}/>{t("Link reply","关联回复","關聯回覆","Vincular respuesta")}</button></div>}{error&&<p role="alert">{error}</p>}</section>
}
