import { useState } from "react";
import { ArrowUpRight, Mail, PenLine } from "lucide-react";
import { StepBack } from "./StepBack";
import { useDesk } from "./context";
import { inSource, labels, useText, type Locale, type SupplierThread } from "./model";
import { answeredCount, extractSupplierAnswers, manufacturerGroup, proposal, sampleReply } from "./supplierMail";
import { StoredSupplierThread, SupplierThreadCard } from "./SupplierThread";
import { CompanyMailbox } from "./CompanyMailbox";
import type { Catalog } from "../lib/model";
import { catalogDescription } from "../lib/productText";

function exampleThread(locale: Locale, catalog: Catalog): SupplierThread {
  const lines=[{product:"FLO-305PT",needed:30,onHand:5},{product:"MET-UBS-118",needed:6,onHand:4},
    {product:"MET-WS-1448",needed:10,onHand:6},{product:"MET-UBIB-1824",needed:4,onHand:1}];
  const draft=proposal(lines,locale,catalog),to="supply@example.test";
  // This example includes a partial quantity, a missing arrival date and an unanswered model.
  const offered=lines.map((l,i)=>i===0?{...l,needed:l.needed-5}:l);
  const body=sampleReply(offered,locale), now=Date.now();
  const manufacturer={id:"MFR-0001",name:inSource(locale,"Example Equipment Co.","示例设备厂","範例設備廠","Fabricante de ejemplo")};
  return {...draft,to,lines,manufacturer,project:"",inquiry:"",sentAt:now-3600000,
    replies:[{id:"sample-first-reply",sender:to,subject:"Re: "+draft.subject,body,receivedAt:now-1200000,answers:extractSupplierAnswers(body,lines)}]};
}

function Example({matching}:{matching:boolean}) {
  const d=useDesk(),t=useText(),[thread,setThread]=useState(()=>exampleThread(d.locale,d.catalog));
  const owner=thread.manufacturer!;
  return <><div className="lx-manufacturer-tabs"><button aria-pressed={matching} onClick={()=>d.go("suppliers","matching")}>{t("Manufacturer matching","厂家归属依据","廠家歸屬依據","Asociación de fabricantes")}</button>
    <button aria-pressed={!matching} onClick={()=>d.go("suppliers","example")}>{t("Inquiry and replies","询货与回信","詢貨與回信","Consulta y respuestas")}</button></div>
    {matching?<section className="lx-supplier-mail" data-manufacturer-example><div className="lx-supply-pick-head"><strong>{owner.name} · {owner.id}</strong><span>{t("4 models · 1 inquiry","4 个型号 · 1 封询货","4 個型號 · 1 封詢貨","4 modelos · 1 consulta")}</span></div>
      <p className="lx-supplier-receipt">{t("The four product records in this example link to the same manufacturer ID.","示例中的四款商品在档案里登记了同一个厂家编号，库存不足时自动合为一组。","範例中的四款商品在檔案裡登記了同一個廠家編號，庫存不足時自動合為一組。","Los cuatro artículos del ejemplo tienen el mismo identificador de fabricante y se agrupan al faltar existencias.")}</p>
      <div className="lx-supply-table-wrap"><table className="lx-supply-table lx-matching-table"><thead><tr>{[t("Product model","商品型号","商品型號","Modelo"),t("Registered manufacturer","档案登记厂家","檔案登記廠家","Fabricante registrado"),t("Manufacturer ID","厂家编号","廠家編號","ID de fabricante")].map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
        <tbody>{thread.lines.map(l=><tr key={l.product}><th scope="row">{d.catalog[l.product]?.sku||l.product}{d.catalog[l.product]&&<small>{catalogDescription(d.catalog[l.product],d.locale)}</small>}</th><td>{owner.name}</td><td>{owner.id}</td></tr>)}</tbody></table></div>
      <p className="lx-supplier-receipt">{t("Unassigned models appear under Manufacturer not assigned. You can link several at once and enter the recipient when composing an inquiry.","新型号会列入「待关联厂家」，支持一次关联多款商品。生成询货后，由销售手填本次收件邮箱。","新型號會列入「待關聯廠家」，支援一次關聯多款商品。產生詢貨後，由銷售手填本次收件信箱。","Los nuevos modelos quedan por asignar. Se pueden asociar juntos y luego introducir el destinatario de la consulta.")}</p></section>
      :<><p className="lx-supply-example-note">{t("Four models in one email. The manufacturer replied to three.","一封邮件询问四款商品，厂家首封回信答了三款。","一封郵件詢問四款商品，廠家首封回信答了三款。","Un correo para cuatro modelos. El fabricante respondió sobre tres.")}</p>
      <SupplierThreadCard thread={thread} update={setThread}/></>}</>;
}

function ChooseInquiry({close}:{close:()=>void}) {
  const d=useDesk(), t=useText(), [project,setProject]=useState(""),[inquiry,setInquiry]=useState("");
  const items=d.list.filter(q=>q.projectId===project), selected=items.find(q=>q.id===inquiry);
  const cart=d.data.orders?.[inquiry]?.cart??d.data.quotes.find(q=>q.parent===inquiry)?.rows??selected?.floorPlan?.items;
  return <div className="so-panel lx-choose-inquiry"><form onSubmit={e=>{
    e.preventDefault();if(selected)d.openProject(project,cart?.length?"verification":"order",inquiry);
  }}><label>{t("Project","所属项目","所屬專案","Proyecto")}<select required data-supplier-project value={project} onChange={e=>{setProject(e.target.value);setInquiry("");}}>
    <option value="">{t("Choose a project","选择项目","選擇專案","Elegir un proyecto")}</option>
    {d.workspace.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    {project&&!!items.length&&<label>{t("Source inquiry","关联询价","關聯詢價","Consulta de origen")}<select required data-supplier-order value={inquiry} onChange={e=>setInquiry(e.target.value)}>
      <option value="">{t("Choose an inquiry","选择询价","選擇詢價","Elegir una consulta")}</option>{items.map(q=><option key={q.id} value={q.id}>{q.subject}</option>)}</select></label>}
    {project&&!items.length&&<button type="button" onClick={()=>d.openProject(project,"needs")}>{t(...labels.needs)}<ArrowUpRight size={14}/></button>}
    <div className="lx-hstack"><button type="button" onClick={close}>{t("Cancel","取消","取消","Cancelar")}</button>
      <button type="submit" data-open-supplier-order className="lx-dark" disabled={!selected}>{selected&&!cart?.length
        ?t("Select order items","前往订单选品","前往訂單選品","Seleccionar artículos"):t("Check stock and write inquiry","核验库存并写询货邮件","核驗庫存並寫詢貨郵件","Verificar stock y redactar")}</button></div></form></div>;
}

export function SupplierSummaryPage({example,matching,message}:{example:boolean;matching:boolean;message:string}) {
  const d=useDesk(),t=useText();
  const target=message?Object.entries(d.data.supplierThreads??{}).find(([id,s])=>id===message||s.messageId===message||s.replies.some(r=>r.id===message)):undefined;
  const [filter,setFilter]=useState(target?manufacturerGroup(target[1]):"");
  const opened=target?.[0]??"";
  const [mailbox,setMailbox]=useState(false);
  const [composing,setComposing]=useState(false);
  const groups=new Map<string,[string,SupplierThread][]>();
  const groupName=(s:SupplierThread)=>s.manufacturer?s.manufacturer.name+" · "+s.manufacturer.id:s.delivery?s.to:t("Historical inquiries · manufacturer unassigned","历史询货 · 厂家待关联","歷史詢貨 · 廠家待關聯","Consultas anteriores · fabricante sin asignar");
  const all=Object.entries(d.data.supplierThreads??{}).sort((a,b)=>
    (b[1].replies.at(-1)?.receivedAt??b[1].sentAt)-(a[1].replies.at(-1)?.receivedAt??a[1].sentAt));
  for(const entry of all){
    const group=manufacturerGroup(entry[1]);
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group)!.push(entry);
  }
  return <div className="so-page lx-supplier-ledger" data-supplier-ledger>
    <div className="lx-page-head"><h1>{example?t("Four-model inquiry example","四款商品询货示例","四款商品詢貨範例","Ejemplo con cuatro modelos"):t(...labels.suppliers)}</h1>
      {example
        ? <StepBack/>
        : <div className="lx-hstack"><StepBack/><button type="button" onClick={()=>d.go("shortages")}>{t(...labels.shortages)}<ArrowUpRight size={15}/></button>
            <button type="button" onClick={()=>d.go("catalog")}>{t(...labels.catalog)}<ArrowUpRight size={15}/></button>
            <button type="button" data-configure-smtp onClick={()=>setMailbox(true)}><Mail size={14}/>{t("Company mailbox","公司发件邮箱","公司寄件信箱","Correo de empresa")}</button>
            <button type="button" className="lx-dark" aria-expanded={composing} data-compose-supplier onClick={()=>setComposing(!composing)}><PenLine size={14}/>{t("Write inquiry","写询货邮件","寫詢貨郵件","Redactar consulta")}</button></div>}
    </div>
    {example?<Example key={d.locale} matching={matching}/>:<>
      {composing&&<ChooseInquiry close={()=>setComposing(false)}/>}
      <div className="lx-supply-toolbar"><label>{t("Manufacturer","厂家","廠家","Fabricante")} <select value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="">{t("All manufacturers","全部厂家","全部廠家","Todos los fabricantes")}</option>{[...groups].map(([id,items])=><option value={id} key={id}>{groupName(items[0][1])}</option>)}</select></label>
        <div>{!d.scenario?.live&&<button type="button" data-four-model-example onClick={()=>d.go("suppliers","example")}>{t("View four-model example","查看四款商品示例","查看四款商品範例","Ver ejemplo con cuatro modelos")}<ArrowUpRight size={14}/></button>}
        </div></div>
      {!all.length&&<p className="lx-supply-example-note">{t("Sent manufacturer inquiries and their replies appear here. Select out-of-stock items in the order's stock check to start one.","已发询货和收到的回信会显示在这里。","已寄詢貨和收到的回信會顯示在這裡。","Las consultas enviadas y sus respuestas aparecen aquí. Selecciona los artículos en la verificación del pedido.")}</p>}
      {[...groups].filter(([id])=>!filter||filter===id).map(([id,entries])=>{
        const total=entries.reduce((n,[,s])=>n+s.lines.length,0),answered=entries.reduce((n,[,s])=>n+answeredCount(s),0);
        return <section className="lx-supplier-group" key={id} data-manufacturer-group={id}><header><h2>{groupName(entries[0][1])}</h2><span>{inSource(d.locale,
          entries.length+" inquiries · "+answered+"/"+total+" lines answered", entries.length+" 封询货 · 已回复 "+answered+"/"+total+" 项",
          entries.length+" 封詢貨 · 已回覆 "+answered+"/"+total+" 項",entries.length+" consultas · "+answered+"/"+total+" líneas respondidas")}</span></header>
          {entries.map(([id,s],i)=><div key={id}><div className="lx-supply-origin">{d.workspace.projects.find(p=>p.id===s.project)?.name??s.project}
            <button type="button" onClick={()=>d.go("review",s.inquiry)}>{t("Open source order","打开原订单","開啟原訂單","Abrir pedido")}<ArrowUpRight size={12}/></button></div>
            <StoredSupplierThread key={opened===id?"selected":"normal"} mailId={id} initiallyOpen={i===0||opened===id}/></div>)}
        </section>;
      })}
    </>}
    {mailbox&&<CompanyMailbox close={()=>setMailbox(false)}/>}
  </div>;
}
