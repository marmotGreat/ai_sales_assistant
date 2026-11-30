import {useState} from "react";
import {useDesk} from "./context";
import {useText, type MailMessage} from "./model";
import {quoteDeliveryNotice, sentQuotation} from "./quoteDelivery";

export function CustomerDeliveryStatus({inquiry,id}:{inquiry:string;id?:string}){
  const d=useDesk(),t=useText(),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const waiting=d.workspace.unresolvedCustomerMail?.filter(m=>m.inquiry===inquiry&&(!id||m.id===id))??[];
  async function resolve(key:string,accepted:boolean){
    setBusy(true);setError("");
    try{
      const message=await d.api<MailMessage|{ok:true}>("resolve-customer-send",{id:key,accepted});
      if(accepted&&"snapshot" in message&&message.snapshot){
        const snapshot=message.snapshot;
        d.setData(before=>({...before,quotes:before.quotes.map(q=>q.id===snapshot.id?sentQuotation(q,message):q)}));
        d.announce(quoteDeliveryNotice(t,message.method,snapshot.recipient));
      }
      await d.refresh();
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  if(!waiting.length)return null;
  return <section>{waiting.map(m=><div key={m.id}><p>{t("Check delivery with your mailbox","请在公司邮箱核对投递结果","請在公司信箱核對投遞結果","Comprueba la entrega en tu correo")} · {m.to}</p>
    <button disabled={busy} onClick={()=>void resolve(m.id,true)}>{t("Confirmed delivered","已核实发出","已核實寄出","Entregado")}</button>
    <button disabled={busy} onClick={()=>void resolve(m.id,false)}>{t("Confirmed unsent","已核实未发出","已核實未寄出","No enviado")}</button></div>)}{error&&<p role="alert">{error}</p>}</section>;
}
