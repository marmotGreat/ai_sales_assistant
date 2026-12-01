import {useEffect,useState} from "react";
import {useDesk} from "./context";
import {useText} from "./model";

export type InboxMessage={id:number;sender:string;subject:string;state:string;received:number;inquiry:string;durationMs?:number|null;itemCount?:number|null};
type Original={body:string;evidence:string;extracted?:{label:string;qty:number|null}[]};
export type InboxPage={messages:InboxMessage[];more:boolean};
export function LiveInbox(){
  const d=useDesk(),t=useText();
  const [pages,setPages]=useState<number[]>([]),[page,setPage]=useState<InboxPage>();
  const [selected,select]=useState(0),[original,setOriginal]=useState<Original>();
  const [error,setError]=useState(""),[retry,setRetry]=useState(0);
  const before=pages.at(-1),inbox=d.scenario?.inbox;
  useEffect(()=>{let active=true;
    d.api<InboxPage>("mailbox-messages",undefined,before?"&before="+before:"").then(items=>{if(active){setPage(items);setError("")}})
      .catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[d.api,before,inbox?.checked,inbox?.busy,inbox?.counts.queued,retry]);
  useEffect(()=>{let active=true;setOriginal(undefined);
    if(selected)d.api<Original>("mailbox-message",undefined,"&id="+selected).then(v=>{if(active)setOriginal(v)})
      .catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[d.api,selected,retry]);
  const names:Record<string,string>={queued:t("Awaiting AI","待识别","待辨識","Pendiente"),inquiry:t("Quote inquiry","报价咨询","報價諮詢","Consulta de cotización"),extracted:t("Quote inquiry","报价咨询","報價諮詢","Consulta de cotización"),
    revision:t("Revised inquiry","修改询价","修改詢價","Revisión"),review:t("Review","待核对","待核對","Revisar"),other:t("Other","其他邮件","其他郵件","Otro"),
    supplier:t("Manufacturer reply","厂家回复","廠家回覆","Respuesta del fabricante"),reply:t("Customer reply","客户回复","客戶回覆","Respuesta del cliente")};
  return <section className="lx-live-inbox"><h2>{t("Synced messages","已同步来信","已同步來信","Correo sincronizado")}</h2>
    {page && page.messages.length>0&&<div className="lx-mail-table-wrap"><table><thead><tr>
      <th>{t("From","发件人","寄件者","Remitente")}</th><th>{t("Subject","主题","主旨","Asunto")}</th><th>{t("Received","收件时间","收件時間","Recibido")}</th><th>{t("Processing status","处理状态","處理狀態","Estado")}</th>
    </tr></thead><tbody>{page.messages.map(m=>{
      const opensInquiry=!!m.inquiry&&["queued","extracted","inquiry","revision","review"].includes(m.state);
      return <tr key={m.id}><td>{m.sender}</td>
        <td><button type="button" aria-expanded={opensInquiry?undefined:selected===m.id} onClick={()=>m.state==="supplier"&&m.inquiry?d.go("suppliers",m.inquiry):opensInquiry?d.go("review",m.inquiry):select(selected===m.id?0:m.id)}>{m.subject||"—"}</button></td>
        <td>{new Date(m.received).toLocaleString(d.locale)}</td><td>{m.durationMs!=null ? <>{names[m.state]} · {m.itemCount} {t("items","项","項","artículos")} · {m.durationMs} ms</> : names[m.state]}</td></tr>;
    })}</tbody></table></div>}
    {!page&&!error&&<p role="status">{t("Loading messages…","正在加载邮件…","正在載入郵件…","Cargando correos…")}</p>}
    {page?.messages.length===0&&!error&&<p>{t("No messages synced yet.","暂无已同步来信。","暫無已同步來信。","Todavía no hay correo sincronizado.")}</p>}
    {original&&<article><b>{page?.messages.find(m=>m.id===selected)?.subject}</b><pre>{original.body}</pre>{!!original.extracted?.length&&<ul>{original.extracted.map((line,i)=><li key={i}>{line.label}{line.qty!=null&&" × "+line.qty}</li>)}</ul>}{original.evidence&&<small>{t("AI evidence","识别依据","辨識依據","Evidencia")} · {original.evidence}</small>}</article>}
    {(before||page?.more)&&<div>{before&&<button onClick={()=>{select(0);setPages(p=>p.slice(0,-1))}}>{t("Previous","上一页","上一頁","Anterior")}</button>}
      {page?.more&&<button onClick={()=>{select(0);setPages(p=>[...p,page.messages[page.messages.length-1].id])}}>{t("Next","下一页","下一頁","Siguiente")}</button>}</div>}
    {error&&<p role="alert">{error} <button onClick={()=>setRetry(n=>n+1)}>{t("Retry","重试","重試","Reintentar")}</button></p>}
  </section>;
}
