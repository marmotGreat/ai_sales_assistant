import { useEffect, useState } from "react";
import { usd } from "../lib/model";
import { useDesk } from "./context";
import { useText, type Text } from "./model";

export const submitForApproval: Text = ["Submit for employee approval","提交员工确认","提交員工確認","Enviar para aprobación"];
export const awaitingApproval: Text = ["Awaiting employee approval","待员工确认","待員工確認","Pendiente de aprobación"];

type Draft = {id:string;revision:string;to:string;subject:string;body:string;quoteId?:string;total?:number;rows?:{product:string;qty:number;unit:number}[]};

export function EmailApprovals(){
  const d=useDesk(),t=useText();
  const [items,setItems]=useState<Draft[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    d.api<{items:Draft[]}>("email-approvals").then(r=>{if(active)setItems(r.items)}).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[d.api,d.scenario?.mail?.revision]);
  async function decide(item:Draft,send:boolean){
    setBusy(true);setError("");
    try{
      await d.api(send?"approve-email":"discard-email",{id:item.id,revision:item.revision});
      setItems(old=>old.filter(r=>r.id!==item.id));
      d.announce(send?t("Email sent","邮件已发送","郵件已寄出","Correo enviado"):t("Draft dismissed","已移出待审批列表","已移出待審批清單","Borrador descartado"));
      await d.refresh();
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  if(!items.length&&!error)return null;
  return <section className="lx-reply"><h2>{t(...awaitingApproval)} · {items.length}</h2>
    {error&&<p role="alert">{error}</p>}
    {items.map(item=><details key={item.revision}><summary>{item.subject} · {item.to}</summary>
      <p>{t("Recipient","收件人","收件人","Destinatario")} · {item.to}</p><pre>{item.body}</pre>
      {item.quoteId&&<div><strong>{item.quoteId} · {usd(item.total??0)}</strong>{item.rows?.map(row=><p key={row.product}>{row.product} · {row.qty} × {usd(row.unit)}</p>)}</div>}
      {!d.scenario?.sharedDemo&&<div className="lx-supplier-actions">
        <button disabled={busy} onClick={()=>void decide(item,false)}>{t("Dismiss draft","退回草稿","退回草稿","Descartar borrador")}</button>
        <button className="lx-dark" disabled={busy} onClick={()=>void decide(item,true)}>{t("Approve and send","确认并发送","確認並寄送","Aprobar y enviar")}</button></div>}
    </details>)}</section>;
}
