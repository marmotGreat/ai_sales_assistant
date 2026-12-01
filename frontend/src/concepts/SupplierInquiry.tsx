import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Mail, Send } from "lucide-react";
import { useDesk } from "./context";
import { labels, locales, langNames, useText, type Locale, type CheckRow, type Manufacturer, type SupplierLine, type SupplierThread, type WorkspaceData } from "./model";
import { submitForApproval, awaitingApproval } from "./EmailApprovals";
import { dailyDraftKey, mailKey, proposal, replaceSupplierItems, restoreSupplierDeliveries, supplierItems, switchSupplierLanguage, upgradeSupplierDraft } from "./supplierMail";
import { SenderAddress } from "./SenderAddress";
import { businessDay, supplierInquiryGroups, type ShortageCheck } from "./shortages";
import { useBusinessDay } from "./useShortages";
import { SupplierAssignmentTable } from "./SupplierShortagePicker";
import { catalogDescription, productName } from "../lib/productText";
import { uid } from "../lib/model";

type Props = {project:string;inquiry:string;job:string;rows:CheckRow[];ready:boolean;onStockChanged:()=>void};

export function SupplierInquiry({project,inquiry,job,rows,ready,onStockChanged}: Props) {
  const d=useDesk(),t=useText(),today=useBusinessDay();
  const threads=Object.entries(d.data.supplierThreads??{}).filter(([,s])=>s.project===project&&s.inquiry===inquiry).sort((a,b)=>b[1].sentAt-a[1].sentAt);
  const checks=useMemo(()=>rows.flatMap(r=>(r.status==="short"||r.status==="out")&&r.onHand!=null&&r.checked&&r.qty>r.onHand
    ?[{product:r.product,needed:r.qty,onHand:r.onHand,checked:r.checked,project,inquiry}]:[]),[rows,project,inquiry]);
  const {pending,groups,unassigned,covered}=useMemo(()=>supplierInquiryGroups(checks,d.data.supplierThreads??{},d.workspace,today),[checks,d.data.supplierThreads,d.workspace,today]);
  const unresolved=(d.workspace.unresolvedSupplierMail??[]).filter(m=>m.project===project&&m.inquiry===inquiry);
  if(!checks.length&&!threads.length&&!unresolved.length)return null;
  const draftProps={project,inquiry,job,checks,today,ready,onStockChanged};
  const drafts=d.workspace.manufacturers.flatMap(manufacturer=>{
    const items=groups.get(manufacturer.id);
    if(!items)return [];
    const scope=JSON.stringify([project,inquiry,manufacturer.id,today]);
    const excluded=d.data.supplierExclusions?.[scope]??[];
    return [{manufacturer,pending:items,scope,selected:items.filter(l=>!excluded.includes(l.product))}];
  });
  const count=drafts.filter(draft=>draft.selected.length>0).length;
  return <section className="lx-supplier-area" data-supplier-orders id="supplier-inquiries">
    <div className="lx-supply-toolbar"><h3><Mail size={17}/>{t("Supplier Inquiries","向供应商询货","向供應商詢貨","Consultas a proveedores")}</h3>
      <button type="button" onClick={()=>d.go("shortages")}>{t(...labels.shortages)}<ArrowUpRight size={14}/></button></div>
    {!!checks.length&&checks.every(c=>businessDay(c.checked)!==today)&&<p>{t("The previous day's shortages have closed. Recheck stock for today.","上日缺货信息已关闭，可重新查询今天的库存。","上日缺貨資訊已關閉，可重新查詢今天的庫存。","El día anterior está cerrado. Consulta el stock de hoy.")}</p>}
    {unresolved.map(mail=><DeliveryResolution key={mail.messageId} mail={mail}/>)}
    {ready&&!!pending.length&&<>
      <SupplierAssignmentTable lines={pending} unassigned={unassigned.length}/>
      <section className="lx-inquiry-drafts" data-inquiry-drafts>
        <header><h4>{t("Inquiry emails","询货邮件","詢貨郵件","Correos de consulta")}</h4>
          <span aria-live="polite" data-draft-count={count}>{t(count+" drafts",count+" 封草稿",count+" 封草稿",count+" borradores")}</span></header>
        {!drafts.length&&<p>{t("Assign a supplier above to start a draft. Items for the same supplier share one email.",
          "在上方选择供应商，同一家供应商的商品会合并到一封邮件。","在上方選擇供應商，同一家供應商的商品會合併到一封郵件。",
          "Elige un proveedor arriba. Sus artículos se agrupan en un solo correo.")}</p>}
        {drafts.map(group=><ManufacturerDraft key={group.scope} {...draftProps} {...group}/>)}
      </section>
    </>}
    {!!covered.length&&<div className="lx-covered-shortages">{covered.map(r=><div key={r.product} data-covered-shortage={r.product}><b>{d.catalog[r.product]?.sku||r.product}</b>
      {d.catalog[r.product]&&<span>{catalogDescription(d.catalog[r.product],d.locale)}</span>}
      <span>{r.manufacturer&&r.manufacturer.name+" · "}{r.replied?t("Supplier replied","供应商已回复","供應商已回覆","Proveedor respondió"):t("Already asked · awaiting details","已询货 · 待供应商确认","已詢貨 · 待供應商確認","Ya consultado · pendiente")}{r.available!==null&&" · "+t("Available ","可供 ","可供 ","Disponibles ")+r.available}{r.availableOn&&" · "+t("Expected availability ","预计有货 ","預計有貨 ","Disponibilidad prevista ")+r.availableOn}{r.replied&&!r.availableOn&&!r.eta&&" · "+t("Arrival pending","到货时间待确认","到貨時間待確認","Entrega por confirmar")}{r.eta&&" · "+t("ETA ","到货 ","到貨 ","Entrega ")+r.eta}</span>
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

function ManufacturerDraft({project,inquiry,job,manufacturer,pending,scope,selected,checks,today,ready,onStockChanged}:Omit<Props,"rows">&{manufacturer:Manufacturer;pending:SupplierLine[];scope:string;selected:SupplierLine[];checks:ShortageCheck[];today:number}) {
  const d=useDesk(),t=useText();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [drafting,setDrafting]=useState(false);
  const [open,setOpen]=useState(false),editorId=useId();
  const submitting=useRef(false),mounted=useRef(false),approval=useRef("");
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const draftKey=(lines:SupplierLine[])=>dailyDraftKey(today,mailKey(project,inquiry,lines,manufacturer.id));
  const key=draftKey(selected),initial=proposal(selected,d.locale,d.catalog);
  const priorDemo=Object.values(d.data.supplierThreads??{}).filter(s=>s.delivery!=="smtp"&&s.project===project&&s.inquiry===inquiry
    &&businessDay(s.sentAt)===today&&s.manufacturer?.id===manufacturer.id&&mailKey(project,inquiry,s.lines)===mailKey(project,inquiry,selected))
    .sort((a,b)=>b.sentAt-a.sentAt)[0];
  if(selected.length>1){
    const addresses=new Set(selected.map(l=>d.data.supplierMail?.[draftKey([l])]?.to.trim()).filter(Boolean));
    if(addresses.size===1)initial.to=[...addresses][0]!;
  }
  const saved=d.data.supplierMail?.[key]??(priorDemo&&{to:priorDemo.to,subject:priorDemo.subject,body:priorDemo.body,itemLanguage:priorDemo.itemLanguage,itemFormat:priorDemo.itemFormat,subjectFormat:priorDemo.subjectFormat});
  const stored=saved?upgradeSupplierDraft(saved,selected,d.locale,d.catalog):initial,recipient=d.data.supplierRecipients?.[scope];
  const sender=d.workspace.supplierSender;
  const companyDelivery=!!(d.scenario?.live||sender);
  const senderUnavailable=companyDelivery&&!sender;
  const mail={...stored,to:recipient??stored.to};
  const language=mail.itemLanguage??d.locale;
  const setData=d.setData;
  useEffect(()=>{
    if(recipient!==undefined||!stored.to)return;
    setData(prev=>prev.supplierRecipients?.[scope]!==undefined?prev:
      {...prev,supplierRecipients:{...prev.supplierRecipients,[scope]:stored.to}});
  },[setData,scope,recipient,stored.to]);
  const disabled=busy||drafting||!ready;
  approval.current=ready?key:"";

  function changeLanguage(target:Locale) {
    setError("");
    d.setData(prev=>{
      const current=upgradeSupplierDraft(prev.supplierMail?.[key]??mail,selected,d.locale,d.catalog);
      return {...prev,supplierMail:{...prev.supplierMail,[key]:switchSupplierLanguage(current,selected,language,target,d.catalog)}};
    });
  }
  function choose(lines:SupplierLine[]) {
    const lang=mail.itemLanguage??d.locale;
    const current=lang===d.locale?initial:proposal(selected,lang,d.catalog);
    const nextKey=draftKey(lines), next=proposal(lines,lang,d.catalog);
    const overlaps=lines.some(l=>selected.some(s=>s.product===l.product));
    setError("");
    d.setData(prev=>{
      const drafts={...prev.supplierMail};
      if(lines.length&&drafts[nextKey]){
        const existing=upgradeSupplierDraft(drafts[nextKey],lines,d.locale,d.catalog);
        drafts[nextKey]=switchSupplierLanguage(existing,lines,d.locale,lang,d.catalog);
      } else if(lines.length&&overlaps) {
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
      const generated=await d.api<{subject:string;body:string}>("draft-supplier",{project,inquiry,job,manufacturer:manufacturer.id,language,lines:selected});
      if(mounted.current&&approval.current===key)d.setData(prev=>{
        const current=upgradeSupplierDraft(prev.supplierMail?.[key]??mail,selected,d.locale,d.catalog);
        if((current.itemLanguage??d.locale)!==language)return prev;
        const template=proposal(selected,language,d.catalog);
        const subject=current.subject.trim()&&current.subject!==template.subject?current.subject:generated.subject;
        return {...prev,supplierMail:{...prev.supplierMail,[key]:{...current,...generated,subject,itemLanguage:language,itemFormat:"description",subjectFormat:"short"}}};
      });
    }catch(e){if(mounted.current)setError((e as Error).message)}finally{if(mounted.current)setDrafting(false)}
  }
  async function confirm() {
    if(submitting.current||disabled||senderUnavailable||!selected.length)return;
    if(!mail.subject.trim()||!mail.body.trim()){
      setError(t("Enter a subject and message.","请填写邮件主题和正文。","請填寫郵件主旨和內文。","Escribe el asunto y el mensaje."));return;
    }
    submitting.current=true;setBusy(true);setError("");
    try {
      const current=await d.api<WorkspaceData>("workspace");
      if(!mounted.current||approval.current!==key)return;
      if(businessDay(Date.now())!==today){d.announce(t("The day has closed. Recheck stock.","昨日缺货信息已关闭，请重新核验库存。","昨日缺貨資訊已關閉，請重新核驗庫存。","El día ha cerrado. Verifica el stock."));return;}
      if(selected.some(l=>current.productManufacturers?.[l.product]!==manufacturer.id)){
        await d.refresh();d.announce(t("Supplier changed. Review the updated groups.","供应商归属已变更，请核对重新分组的询货。","供應商歸屬已變更，請核對重新分組的詢貨。","El proveedor cambió. Revisa los nuevos grupos."));return;
      }
      if(selected.some(l=>current.stock[l.product]?.qty!==l.onHand)){
        d.announce(t("Stock changed. Rechecking the shortages.","库存已变动，正在重新核验缺口。","庫存已變動，正在重新核驗缺口。","El stock cambió. Volviendo a verificar."));onStockChanged();return;
      }
      if(companyDelivery){
        const draftPayload={project,inquiry,job,manufacturer:manufacturer.id,lines:selected,
          from:sender,to:mail.to.trim(),subject:mail.subject,body:mail.body};
        if(d.scenario?.sharedDemo){
          await d.api("submit-email",{kind:"supplier",draft:draftPayload});
          d.announce(t(...awaitingApproval));return;
        }
        const receipt=await d.api<SupplierThread>("send-supplier",draftPayload);
        d.setData(prev=>restoreSupplierDeliveries(prev,{[receipt.messageId!]:receipt}));
        await d.refresh();
        d.announce(t("Email sent to ","邮件已发送至 ","郵件已寄至 ","Correo enviado a ")+receipt.to);
        return;
      }
      const sentAt=Date.now(),messageId="<"+uid()+"@inventory.example.test>";
      const thread:SupplierThread={to:mail.to.trim(),subject:mail.subject.trim(),body:mail.body,delivery:"simulated",
        manufacturer,project,inquiry,lines:selected.map(line=>({...line})),sentAt,messageId,replies:[]};
      const changed=await d.recordSupplierInquiry(prev=>{
        const receipts=restoreSupplierDeliveries(prev,current.supplierDeliveries,d.catalog);
        const latest=supplierInquiryGroups(checks,receipts.supplierThreads??{},current,today).groups.get(manufacturer.id)??[];
        if(selected.some(line=>!latest.some(r=>r.product===line.product)))return prev;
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
  const preview=selected.slice(0,3).map(line=>{
    const product=d.catalog[line.product];
    return (product?productName(product,language):line.product)+" × "+(line.needed-line.onHand);
  }).join(" / ");
  return <article className="lx-supplier-mail lx-draft-card" data-supplier-composer={manufacturer.id}>
    <button type="button" className="lx-draft-toggle" data-edit-supplier-draft aria-controls={editorId} aria-expanded={open} onClick={()=>setOpen(!open)}>
      <Mail size={17} aria-hidden="true"/><span className="lx-draft-overview"><strong>{manufacturer.name}</strong>
        <small>{preview||t("No items selected","尚未选入商品","尚未選入商品","Sin artículos seleccionados")}{selected.length>3&&" …"}</small></span>
      <span className="lx-draft-action">{open?t("Close draft","收起草稿","收起草稿","Cerrar borrador"):selected.length?t("Edit draft","编辑草稿","編輯草稿","Editar borrador")
        :t("Choose items","选择商品","選擇商品","Elegir artículos")}<ChevronDown size={14}/></span>
    </button>
    <div id={editorId} hidden={!open}>{open&&<>
      <details className="lx-mail-inclusions"><summary>{t("Items in this email","本封邮件的商品","這封郵件的商品","Artículos de este correo")} ({selected.length}/{pending.length})</summary>
        {pending.map(line=>{
          const product=d.catalog[line.product];
          return <label key={line.product}><input type="checkbox" data-select-shortage={line.product} disabled={disabled}
            checked={selected.some(s=>s.product===line.product)} onChange={e=>choose(pending.filter(s=>s.product===line.product?e.target.checked:selected.some(x=>x.product===s.product)))}/>
            <span>{product?catalogDescription(product,language):line.product} × {line.needed-line.onHand}</span></label>;
        })}</details>
      {!!selected.length&&<form onSubmit={e=>{e.preventDefault();void confirm();}} data-supplier-inquiry={selected.map(l=>l.product).join(",")}>
        <label><span>{t("Email language","邮件语言","郵件語言","Idioma del correo")}</span>
          <select data-supplier-language value={language} disabled={disabled} onChange={e=>changeLanguage(e.target.value as Locale)}>
            {locales.map(locale=><option key={locale} value={locale} lang={locale}>{langNames[locale]}</option>)}
          </select></label>
        {d.scenario?.deepseek&&<div className="lx-supplier-actions"><button type="button" disabled={disabled} onClick={()=>void writeDraft()}>
          {drafting?t("Drafting…","拟写中…","擬寫中…","Redactando…"):t("Draft with AI","AI 拟写询货邮件","AI 擬寫詢貨郵件","Redactar con IA")}</button></div>}
        {companyDelivery&&<p className="lx-supplier-from">{t("From","发件人","寄件人","De")} <SenderAddress address={sender}/></p>}
        <label><span>{t("Supplier email","供应商邮箱","供應商信箱","Correo del proveedor")}</span>
          <input type="email" required autoComplete="off" maxLength={254} data-supplier-to disabled={disabled} placeholder={t("Enter this supplier’s email","填写这家供应商的收件邮箱","填寫這家供應商的收件信箱","Introduce el correo de este proveedor")} value={mail.to} onChange={e=>edit("to",e.target.value)}/></label>
        <label><span>{t("Subject","主题","主旨","Asunto")}</span><input required maxLength={200} data-supplier-subject disabled={disabled} value={mail.subject} onChange={e=>edit("subject",e.target.value)}/></label>
        <label><span>{t("Message","正文","內文","Mensaje")}</span><textarea required rows={6} maxLength={60000} data-supplier-body disabled={disabled} value={mail.body} onChange={e=>edit("body",e.target.value)}/></label>
        <div className="lx-supplier-actions lx-simulate-actions">{error&&<p role="alert" className="lx-form-error">{error}</p>}
          <button type="submit" className="lx-dark" data-send-supplier aria-busy={busy} disabled={disabled||senderUnavailable}>
            <Send size={14}/>{d.scenario?.sharedDemo?t(...submitForApproval):companyDelivery?(busy?t("Sending…","正在发送…","正在寄送…","Enviando…"):t("Send email","发送邮件","寄送郵件","Enviar correo"))
              :busy?t("Simulating…","正在模拟发送…","正在模擬寄送…","Simulando…"):t("Send email (simulated)","发送邮件（模拟）","寄送郵件（模擬）","Enviar correo (simulado)")}</button>
        </div>
      </form>}
      {!selected.length&&<p className="lx-supplier-receipt">{t("Select models for this email.","勾选要向这家厂商询货的型号。","勾選要向這家廠商詢貨的型號。","Elige los modelos para este correo.")}</p>}
    </>}</div>
    </article>;
}
