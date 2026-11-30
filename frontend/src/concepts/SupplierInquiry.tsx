import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Mail, Send } from "lucide-react";
import { useDesk } from "./context";
import { labels, useText, type CheckRow, type Manufacturer, type SupplierLine, type SupplierThread, type WorkspaceData } from "./model";
import { dailyDraftKey, mailKey, proposal, replaceSupplierItems, restoreSupplierDeliveries, supplierItems, upgradeSupplierDraft } from "./supplierMail";
import { CompanyMailbox } from "./CompanyMailbox";
import { businessDay, orderKey, shortageRows, type ShortageCheck } from "./shortages";
import { useBusinessDay } from "./useShortages";
import { catalogDescription } from "../lib/productText";
import { uid } from "../lib/model";

type Props = {project:string;inquiry:string;job:string;rows:CheckRow[];ready:boolean;onStockChanged:()=>void};

export function SupplierInquiry({project,inquiry,job,rows,ready,onStockChanged}: Props) {
  const d=useDesk(),t=useText(),today=useBusinessDay();
  const threads=Object.entries(d.data.supplierThreads??{}).filter(([,s])=>s.project===project&&s.inquiry===inquiry).sort((a,b)=>b[1].sentAt-a[1].sentAt);
  const checks=useMemo(()=>rows.flatMap(r=>(r.status==="short"||r.status==="out")&&r.onHand!=null&&r.checked&&r.qty>r.onHand
    ?[{product:r.product,needed:r.qty,onHand:r.onHand,checked:r.checked,project,inquiry}]:[]),[rows,project,inquiry]);
  const book=useMemo(()=>shortageRows(checks,d.data.supplierThreads??{},d.workspace,today),[checks,d.data.supplierThreads,d.workspace,today]);
  const groups=new Map<string,SupplierLine[]>(),unknown:SupplierLine[]=[],known=checks.filter(c=>businessDay(c.checked)===today);
  const covered=book.filter(r=>r.day===today&&r.stage!=="unasked"&&r.orders.has(orderKey(project,inquiry))&&known.some(c=>c.product===r.product));
  for(const c of known){
    const row=book.find(r=>r.day===today&&r.product===c.product&&r.orders.has(orderKey(project,inquiry))&&r.stage==="unasked");
    if(!row)continue;
    const {product,needed,onHand}=c,line={product,needed,onHand},id=row.manufacturer?.id;
    if(!id){unknown.push(line);continue;}
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id)!.push(line);
  }
  const unresolved=(d.workspace.unresolvedSupplierMail??[]).filter(m=>m.project===project&&m.inquiry===inquiry);
  if(!checks.length&&!threads.length&&!unresolved.length)return null;
  const draftProps={project,inquiry,job,checks:known,today,ready,onStockChanged};
  return <section className="lx-supplier-area" data-supplier-orders id="supplier-inquiries">
    <div className="lx-supply-toolbar"><h3><Mail size={17}/>{t("Supplier Inquiries","向供应商询货","向供應商詢貨","Consultas a proveedores")}</h3>
      <button type="button" onClick={()=>d.go("shortages")}>{t(...labels.shortages)}<ArrowUpRight size={14}/></button></div>
    {!!checks.length&&!known.length&&<p>{t("The previous day's shortages have closed. Recheck stock for today.","上日缺货信息已关闭，可重新查询今天的库存。","上日缺貨資訊已關閉，可重新查詢今天的庫存。","El día anterior está cerrado. Consulta el stock de hoy.")}</p>}
    {unresolved.map(mail=><DeliveryResolution key={mail.messageId} mail={mail}/>)}
    {ready&&!!unknown.length&&<ManufacturerDraft {...draftProps} pending={unknown}/>}
    {ready&&d.workspace.manufacturers.filter(m=>groups.has(m.id)).map(m=><ManufacturerDraft key={m.id} {...draftProps} manufacturer={m} pending={groups.get(m.id)!}/>)}
    {!!covered.length&&<div className="lx-covered-shortages">{covered.map(r=><div key={r.key} data-covered-shortage={r.product}><b>{d.catalog[r.product]?.sku||r.product}</b>
      {d.catalog[r.product]&&<span>{catalogDescription(d.catalog[r.product],d.locale)}</span>}
      <span>{r.manufacturer&&r.manufacturer.name+" · "}{r.stage==="replied"?t("Using today's reply","沿用今日答复","沿用今日答覆","Respuesta de hoy"):r.unmatched?t("Reply needs matching","已收信 · 待核对型号","已收信 · 待核對型號","Respuesta por asociar"):t("Already asked today · awaiting reply","今日已询 · 待回复","今日已詢 · 待回覆","Ya consultado · pendiente")}{r.available!==null&&" · "+t("Available ","可供 ","可供 ","Disponibles ")+r.available}{r.eta&&" · "+t("ETA ","到货 ","到貨 ","Entrega ")+r.eta}</span>
      <button type="button" onClick={()=>d.go("suppliers",r.threadId)}>{t("View email","查看往来","查看往來","Ver correo")}</button></div>)}</div>}
    {threads.map(([id,thread])=><details key={id} className="lx-supplier-original" data-supplier-thread={thread.to}>
      <summary>{t("Sent email","已发邮件","已寄郵件","Correo enviado")} · {thread.to} · {thread.subject}</summary><p>{thread.body}</p></details>)}
  </section>;
}

function DeliveryResolution({mail}:{mail:NonNullable<WorkspaceData["unresolvedSupplierMail"]>[number]}) {
  const d=useDesk(),t=useText(),[busy,setBusy]=useState(false),[error,setError]=useState("");
  async function resolve(accepted:boolean){
    if(busy)return;setBusy(true);setError("");
    try{await d.api("resolve-supplier-send",{id:mail.messageId,accepted});await d.refresh();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <div className="lx-supplier-mail lx-delivery-resolution"><strong>{t("Delivery status unknown","发送结果待核实","寄送結果待核實","Estado de envío desconocido")} · {mail.subject}</strong>
    <p>{mail.from} → {mail.to}</p><small>{t("Check the company mail server's delivery log before recording the result.","请核对公司邮件服务器的投递记录，再登记结果。","請核對公司郵件伺服器的投遞紀錄，再登記結果。","Comprueba el registro del servidor antes de indicar el resultado.")}</small>
    <div className="lx-supplier-actions"><button disabled={busy} onClick={()=>void resolve(false)}>{t("Verified as unsent","已核实未发出","已核實未寄出","Verificado sin envío")}</button>
      <button disabled={busy} onClick={()=>void resolve(true)}>{t("Verified as sent","已核实已发出","已核實已寄出","Verificado como enviado")}</button></div>{error&&<p role="alert">{error}</p>}</div>;
}

function ManufacturerDraft({project,inquiry,job,manufacturer,pending,checks,today,ready,onStockChanged}:Omit<Props,"rows">&{manufacturer?:Manufacturer;pending:SupplierLine[];checks:ShortageCheck[];today:number}) {
  const d=useDesk(),t=useText();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [connecting,setConnecting]=useState(false);
  const [drafting,setDrafting]=useState(false);
  const submitting=useRef(false),mounted=useRef(false),approval=useRef("");
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const scope=JSON.stringify([project,inquiry,manufacturer?.id??"",today]);
  const excluded=d.data.supplierExclusions?.[scope]??[];
  const selected=pending.filter(l=>!excluded.includes(l.product));
  const draftKey=(lines:SupplierLine[])=>dailyDraftKey(today,mailKey(project,inquiry,lines,manufacturer?.id));
  const key=draftKey(selected),initial=proposal(selected,d.locale,d.catalog);
  const previous=d.data.supplierMail?.[dailyDraftKey(today,mailKey(project,inquiry,selected))];
  const priorDemo=Object.values(d.data.supplierThreads??{}).filter(s=>s.delivery!=="smtp"&&s.project===project&&s.inquiry===inquiry
    &&businessDay(s.sentAt)===today&&(!s.manufacturer||s.manufacturer.id===manufacturer?.id)&&mailKey(project,inquiry,s.lines)===mailKey(project,inquiry,selected))
    .sort((a,b)=>b.sentAt-a.sentAt)[0];
  if(previous){initial.to=previous.to;}
  if(selected.length>1){
    const addresses=new Set(selected.map(l=>d.data.supplierMail?.[draftKey([l])]?.to.trim()).filter(Boolean));
    if(addresses.size===1)initial.to=[...addresses][0]!;
  }
  const saved=d.data.supplierMail?.[key]??previous??(priorDemo&&{to:priorDemo.to,subject:priorDemo.subject,body:priorDemo.body,itemLanguage:priorDemo.itemLanguage});
  const stored=saved?upgradeSupplierDraft(saved,selected,d.locale,d.catalog):initial,recipient=d.data.supplierRecipients?.[scope];
  const companyDelivery=!!(d.scenario?.live||d.workspace.supplierSender);
  const exampleTo=companyDelivery?"":(manufacturer?.id.toLowerCase()??"supplier")+"@example.test";
  const mail={...stored,to:recipient??(stored.to||exampleTo)};
  const setData=d.setData;
  useEffect(()=>{
    if(recipient!==undefined||!stored.to)return;
    setData(prev=>prev.supplierRecipients?.[scope]!==undefined?prev:
      {...prev,supplierRecipients:{...prev.supplierRecipients,[scope]:stored.to}});
  },[setData,scope,recipient,stored.to]);
  const disabled=busy||drafting||!ready;
  approval.current=ready?key:"";

  function choose(lines:SupplierLine[]) {
    const lang=mail.itemLanguage??d.locale;
    const current=lang===d.locale?initial:proposal(selected,lang,d.catalog);
    const nextKey=draftKey(lines), next=proposal(lines,lang,d.catalog);
    const overlaps=lines.some(l=>selected.some(s=>s.product===l.product));
    setError("");
    d.setData(prev=>{
      const drafts={...prev.supplierMail};
      if(lines.length&&!drafts[nextKey]&&overlaps) {
        const updatedBody=mail.body===current.body?next.body:replaceSupplierItems(mail.body,
          supplierItems(selected,lang,d.catalog),supplierItems(lines,lang,d.catalog));
        drafts[nextKey]={...next,to:mail.to,subject:mail.subject===current.subject?next.subject:mail.subject,body:updatedBody};
      }
      return {...prev,supplierExclusions:{...prev.supplierExclusions,[scope]:pending.filter(l=>!lines.some(s=>s.product===l.product)).map(l=>l.product)},supplierMail:drafts};
    });
  }
  function edit(field:"to"|"subject"|"body",value:string) {
    setError("");
    d.setData(prev=>({...prev,supplierMail:{...prev.supplierMail,[key]:{...upgradeSupplierDraft(prev.supplierMail?.[key]??mail,selected,d.locale,d.catalog),[field]:value}},
      supplierRecipients:field==="to"?{...prev.supplierRecipients,[scope]:value}:prev.supplierRecipients}));
  }
  async function writeDraft(){
    if(disabled||!selected.length)return;
    setDrafting(true);setError("");
    try{
      const generated=await d.api<{subject:string;body:string}>("draft-supplier",{project,inquiry,job,manufacturer:manufacturer?.id,language:d.locale,lines:selected});
      if(mounted.current&&approval.current===key)d.setData(prev=>({...prev,supplierMail:{...prev.supplierMail,
        [key]:{...(prev.supplierMail?.[key]??mail),...generated,itemLanguage:d.locale}}}));
    }catch(e){if(mounted.current)setError((e as Error).message)}finally{if(mounted.current)setDrafting(false)}
  }
  async function confirm() {
    if(submitting.current||disabled||!selected.length)return;
    if(companyDelivery&&!d.workspace.supplierSender){setConnecting(true);return;}
    if(!mail.subject.trim()||!mail.body.trim()){
      setError(t("Enter a subject and message.","请填写邮件主题和正文。","請填寫郵件主旨和內文。","Escribe el asunto y el mensaje."));return;
    }
    submitting.current=true;setBusy(true);setError("");
    try {
      const current=await d.api<WorkspaceData>("workspace");
      if(!mounted.current||approval.current!==key)return;
      if(businessDay(Date.now())!==today){d.announce(t("The day has closed. Recheck stock.","昨日缺货信息已关闭，请重新核验库存。","昨日缺貨資訊已關閉，請重新核驗庫存。","El día ha cerrado. Verifica el stock."));return;}
      if(selected.some(l=>{const before=d.workspace.productManufacturers?.[l.product],now=current.productManufacturers?.[l.product];return now!==before&&now!==manufacturer?.id;})){
        await d.refresh();d.announce(t("Manufacturer changed. Review the updated groups.","厂家归属已变更，请核对重新分组的询货。","廠家歸屬已變更，請核對重新分組的詢貨。","El fabricante cambió. Revisa los nuevos grupos."));return;
      }
      if(selected.some(l=>current.stock[l.product]?.qty!==l.onHand)){
        d.announce(t("Stock changed. Rechecking the shortages.","库存已变动，正在重新核验缺口。","庫存已變動，正在重新核驗缺口。","El stock cambió. Volviendo a verificar."));onStockChanged();return;
      }
      if(companyDelivery){
        const receipt=await d.api<SupplierThread>("send-supplier",{project,inquiry,job,manufacturer:manufacturer?.id,lines:selected,
          from:d.workspace.supplierSender,to:mail.to.trim(),subject:mail.subject,body:mail.body});
        d.setData(prev=>restoreSupplierDeliveries(prev,{[receipt.messageId!]:receipt}));
        await d.refresh();
        d.announce(t("Email sent to ","邮件已发送至 ","郵件已寄至 ","Correo enviado a ")+receipt.to);
        return;
      }
      const sentAt=Date.now(),messageId="<"+uid()+"@inventory.example.test>";
      const thread:SupplierThread={to:mail.to.trim(),subject:mail.subject.trim(),body:mail.body,delivery:"simulated",
        manufacturer,project,inquiry,lines:selected.map(line=>({...line})),sentAt,messageId,replies:[]};
      const changed=await d.recordSupplierInquiry(prev=>{
        const receipts=restoreSupplierDeliveries(prev,current.supplierDeliveries);
        const latest=shortageRows(checks,receipts.supplierThreads??{},current,today);
        if(selected.some(line=>!latest.some(r=>r.day===today&&r.product===line.product&&r.stage==="unasked"&&r.manufacturer?.id===manufacturer?.id&&r.orders.has(orderKey(project,inquiry)))))return prev;
        const exclusions={...prev.supplierExclusions},drafts={...prev.supplierMail};
        delete exclusions[scope];delete drafts[key];
        return {...receipts,supplierThreads:{...receipts.supplierThreads,[messageId]:thread},supplierExclusions:exclusions,supplierMail:drafts,
          history:{...prev.history,[inquiry]:[...(prev.history[inquiry]??[]),{when:sentAt,actor:d.current?.owner??"Operator",action:"supplierInquiry",before:thread.to,after:thread.subject}]}};
      });
      d.announce(changed?t("Simulated email sent to ","已模拟发送至 ","已模擬寄送至 ","Envío simulado a ")+thread.to:
        t("Inquiry already recorded. Review the latest status.","询货状态已更新，请查看最新记录。","詢貨狀態已更新，請檢視最新紀錄。","Consulta el estado actualizado."));
    }catch(e){if(mounted.current)setError((e as Error).message);await d.refresh().catch(()=>{});}
    finally{submitting.current=false;if(mounted.current)setBusy(false);}
  }
  const availableLabel=t("On hand","登记在库","登記在庫","En inventario");
  return <div className="lx-supplier-mail" data-supplier-composer={manufacturer?.id??"unassigned"} data-unassigned-shortages={!manufacturer||undefined}>
      <div className="lx-supply-pick-head"><strong>{manufacturer? <>{manufacturer.name} <small>{manufacturer.id}</small></>
        :t("Supplier inquiry","供应商询货邮件","供應商詢貨郵件","Consulta al proveedor")}</strong>
        <label><input type="checkbox" data-select-unassigned-all={!manufacturer||undefined} aria-label={t("Select all shortages","全选缺货商品","全選缺貨商品","Seleccionar todos los faltantes")} disabled={disabled} checked={selected.length===pending.length}
          onChange={e=>choose(e.target.checked?pending:[])}/>{t("Select all","全选","全選","Todos")}</label></div>
      <div className="lx-supply-table-wrap"><table className="lx-supply-table lx-shortage-picker"><thead><tr><th scope="col">{t("Product / Model ID","商品 / Model ID","商品 / Model ID","Producto / Model ID")}</th>
        <th scope="col">{t("Needed","需求量","需求量","Necesario")}</th><th scope="col">{availableLabel}</th><th scope="col">{t("Quantity to ask","本次询货量","本次詢貨量","Cantidad a consultar")}</th>
      </tr></thead><tbody>{pending.map(l=>{
        const checked=selected.some(s=>s.product===l.product),product=d.catalog[l.product];
        return <tr key={l.product}><th scope="row"><label><input type="checkbox" data-select-shortage={l.product} data-unassigned-sku={!manufacturer?l.product:undefined} checked={checked} disabled={disabled}
          onChange={e=>choose(pending.filter(s=>s.product===l.product?e.target.checked:selected.some(x=>x.product===s.product)))}/><span>{product&&catalogDescription(product,d.locale)}<small>{product?.sku||l.product}</small></span></label>
          </th><td>{l.needed}</td><td>{l.onHand}</td><td>{l.needed-l.onHand}</td></tr>;
      })}</tbody></table></div>
      {!!selected.length&&<form onSubmit={e=>{e.preventDefault();void confirm();}} data-supplier-inquiry={selected.map(l=>l.product).join(",")}>
        <div className="lx-supply-toolbar lx-draft-heading"><div><strong>{selected.length>1?t("Combined inquiry","合并询货草稿","合併詢貨草稿","Consulta agrupada"):t("Inquiry draft","询货草稿","詢貨草稿","Borrador de consulta")}</strong><small>{t(selected.length+" models · 1 email",selected.length+" 个型号 · 1 封邮件",selected.length+" 個型號 · 1 封郵件",selected.length+" modelos · 1 correo")}</small></div>
          {d.scenario?.deepseek&&<button type="button" disabled={disabled} onClick={()=>void writeDraft()}>
            {drafting?t("Drafting…","拟写中…","擬寫中…","Redactando…"):t("Draft with DeepSeek","DeepSeek 拟写询货邮件","DeepSeek 擬寫詢貨郵件","Redactar con DeepSeek")}</button>}
        </div>
        {companyDelivery&&d.workspace.supplierSender&&<p>{t("From","发件人","寄件人","De")} · {d.workspace.supplierSender}</p>}
        <label><span>{t("Supplier email","供应商邮箱","供應商信箱","Correo del proveedor")}</span>
          <input type="email" required autoComplete="off" maxLength={254} data-supplier-to disabled={disabled} placeholder={t("Enter the manufacturer's email","手动填写厂家收件邮箱","手動填寫廠家收件信箱","Introduce el correo del fabricante")} value={mail.to} onChange={e=>edit("to",e.target.value)}/></label>
        <label><span>{t("Subject","主题","主旨","Asunto")}</span><input required maxLength={200} data-supplier-subject disabled={disabled} value={mail.subject} onChange={e=>edit("subject",e.target.value)}/></label>
        <label><span>{t("Message","正文","內文","Mensaje")}</span><textarea required rows={6} maxLength={60000} data-supplier-body disabled={disabled} value={mail.body} onChange={e=>edit("body",e.target.value)}/></label>
        <div className="lx-supplier-actions lx-simulate-actions">{error&&<p role="alert" className="lx-form-error">{error}</p>}
          <button type="submit" className="lx-dark" data-send-supplier aria-busy={busy} disabled={disabled}>
            <Send size={14}/>{companyDelivery?(busy?t("Sending…","正在发送…","正在寄送…","Enviando…"):d.workspace.supplierSender?t("Send email","发送邮件","寄送郵件","Enviar correo"):t("Connect company mailbox","连接公司邮箱","連接公司信箱","Conectar correo de empresa"))
              :busy?t("Simulating…","正在模拟发送…","正在模擬寄送…","Simulando…"):t("Send email (simulated)","发送邮件（模拟）","寄送郵件（模擬）","Enviar correo (simulado)")}</button>
        </div>
      </form>}
      {!selected.length&&<p className="lx-supplier-receipt">{t("Select models for this email.","勾选要向这家厂商询货的型号。","勾選要向這家廠商詢貨的型號。","Elige los modelos para este correo.")}</p>}
      {connecting&&<CompanyMailbox close={()=>setConnecting(false)}/>}
    </div>;
}
