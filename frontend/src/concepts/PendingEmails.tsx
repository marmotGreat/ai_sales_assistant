import { useEffect, useState } from "react";
import { usd } from "../lib/model";
import { useDesk } from "./context";
import { useText } from "./model";

type Draft = {id:string;revision:string;to:string;subject:string;body:string;quoteId?:string;total?:number;rows?:{product:string;qty:number;unit:number}[]};

export function PendingEmails(){
  const d=useDesk(),t=useText();
  const [items,setItems]=useState<Draft[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;
    d.api<{items:Draft[]}>("email-approvals").then(r=>{if(active)setItems(r.items)}).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[d.api,d.scenario?.mail?.revision,reload]);
  async function decide(item:Draft,send:boolean){
    setBusy(true);setError("");
    try{
      await d.api(send?"approve-email":"discard-email",{id:item.id,revision:item.revision});
      setItems(old=>old.filter(r=>r.id!==item.id));
      d.announce(send?t("Email sent","邮件已发送","郵件已寄出","Correo enviado"):t("Draft discarded","草稿已删除","草稿已刪除","Borrador descartado"));
      await d.refresh();
    }catch(e){setError((e as Error).message);if((e as {status?:number}).status===409)setReload(n=>n+1)}finally{setBusy(false)}
  }
  if(!items.length&&!error)return null;
  return <section className="lx-reply"><h2>{t("Unsent email drafts","待发送邮件","待寄送郵件","Borradores sin enviar")} · {items.length}</h2>
    {error&&<p role="alert">{error}</p>}
    {items.map(item=><details key={item.revision}><summary>{item.subject} · {item.to}</summary>
      <p>{t("Recipient","收件人","收件人","Destinatario")} · {item.to}</p><pre>{item.body}</pre>
      {item.quoteId&&<div><strong>{item.quoteId} · {usd(item.total??0)}</strong>{item.rows?.map(row=><p key={row.product}>{row.product} · {row.qty} × {usd(row.unit)}</p>)}</div>}
      <div className="lx-supplier-actions">
        <button disabled={busy} onClick={()=>void decide(item,false)}>{t("Discard draft","删除草稿","刪除草稿","Descartar borrador")}</button>
        <button className="lx-dark" disabled={busy} onClick={()=>void decide(item,true)}>{t("Send email","发送邮件","寄送郵件","Enviar correo")}</button></div>
    </details>)}</section>;
}
