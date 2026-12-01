import { useRef, useState } from "react";
import { ChevronRight, FileSpreadsheet, Plus, Upload, X } from "lucide-react";
import { productName } from "../lib/productText";
import { useDesk } from "./context";
import { OrderFooter, OrderSteps } from "./OrderParts";
import { ProjectLink, ProjectPicker, type ProjectChoice } from "./ProjectPicker";
import { blankOrder, withQuantity } from "./ordering";
import { fileBytes } from "./sources";
import { labels, tableSku, useText, type OrderDraft, type OrderLine, type Text } from "./model";
import RequestSummary, { type RequestSource } from "./RequestSummary";
import styles from "./PurchaseRequest.module.css";
import examples from "../../../shared/inquiry-emails.json";

const modes={
  email:["Paste an email","粘贴询价邮件","貼上詢價郵件","Pegar un correo"],
  list:["Paste or upload a list","粘贴或导入清单","貼上或匯入清單","Pegar o importar una lista"],
  reorder:["Reorder","历史复购","歷史回購","Repetir un pedido"],
} satisfies Record<string,Text>;
type Mode=keyof typeof modes;
const textSources = {
  email: ["Customer email", "客户邮件", "客戶郵件", "Correo del cliente"],
  list: ["Pasted list", "粘贴的清单", "貼上的清單", "Lista pegada"],
} satisfies Record<string, Text>;
type TextMode = keyof typeof textSources;
type SubmittedRequest = {id:string; project:string; next:"order"|"options"};
export function NeedsPage({projectId,openLakeside=false}:{projectId?:string;openLakeside?:boolean}){
  const d=useDesk(),t=useText(),[mode,setMode]=useState<Mode>("email");
  const [subject,setSubject]=useState(openLakeside?examples.manual.subjects.en:""),[sender,setSender]=useState(openLakeside?examples.manual.sender:"");
  const [texts,setTexts]=useState(()=>({email:openLakeside?examples.manual.bodies.en.join("\n"):"",list:""}));
  const [files,setFiles]=useState<File[]>([]),[draft,setDraft]=useState<OrderDraft>(blankOrder);
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),lock=useRef(false);
  const [choosing,setChoosing]=useState(false),[submitted,setSubmitted]=useState<SubmittedRequest|null>(null);
  const [reorder,setReorder]=useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const fileList = useRef<HTMLUListElement>(null);
  const sources: RequestSource[] = (Object.keys(textSources) as TextMode[])
    .filter(key => texts[key].trim())
    .map(key => ({
      key, kind: key, title: t(...textSources[key]),
      detail: key === "email" && subject.trim() ? subject.trim() : texts[key].trim().slice(0, 140).replace(/\s+/g, " "),
      open: () => openSource(key),
    }));
  files.forEach((file, index) => sources.push({
    key: "file-" + index, kind: "file", title: file.name,
    detail: Math.ceil(file.size / 1024).toLocaleString(d.locale) + " KB",
    open: () => openSource("list", index),
  }));
  const hasSource = sources.length > 0;
  const canSubmit=hasSource||draft.cart.length>0;
  const previous=d.data.quotes.find(q=>q.id===reorder);
  function addProducts(rows:{product:string;qty:number}[]){
    setDraft(v=>{
      const cart=new Map(v.cart.map(r=>[r.product,r]));
      for(const r of rows){if(d.catalog[r.product])cart.set(r.product,{key:r.product,requested:r.product,product:r.product,qty:Math.min(999999,r.qty+(cart.get(r.product)?.qty||0))});}
      return {...v,cart:[...cart.values()]};
    });
  }
  async function openSubmitted(result: SubmittedRequest) {
    try {
      await d.refresh();
      d.openProject(result.project, result.next, result.id);
    } catch (e) {setError((e as Error).message);}
  }
  async function submit(target: ProjectChoice){
    if(lock.current||!canSubmit||submitted)return;lock.current=true;setBusy(true);setError("");
    try{
      const notes = texts.list.trim() ? [{name: t(...modes.list), text: texts.list}] : [];
      const picked=draft.cart.map(r=>r.product+" × "+r.qty).join("\n");
      const attachments=await Promise.all(files.map(async f=>({name:f.name,bytes:await fileBytes(f)})));
      const result=await d.api<{id:string;project:string}>("import",{
        ...target,
        subject:subject.trim()||(!hasSource?previous?.name:undefined),
        sender:sender.trim(),text:texts.email,notes:hasSource?notes:[{name:t("Selected products","已选商品","已選商品","Productos elegidos"),text:picked}],files:attachments,
      });
      // Goods selected from the catalog in addition to an original document have their own cart lines.
      const cart:OrderLine[]=draft.cart.map(r=>({...r,key:hasSource?"manual:"+r.key:r.key}));
      d.setData(prev=>({...prev,orders:{...prev.orders,[result.id]:{...draft,cart}}}));
      const saved: SubmittedRequest = {...result, next:!hasSource&&cart.length?"options":"order"};
      setSubmitted(saved); setChoosing(false);
      await openSubmitted(saved);
    }finally{lock.current=false;setBusy(false)}
  }
  function continueRequest() {
    if (busy || !canSubmit) return;
    setError("");
    if (submitted) {
      setBusy(true);
      void openSubmitted(submitted).finally(() => setBusy(false));
    } else if (files.length>10||files.some(f=>f.size>8_000_000)||files.reduce((sum,f)=>sum+f.size,0)>17_000_000) {
      setError(t("Select up to 10 workbooks, 8 MB each and 17 MB total.","最多可导入 10 份文件，每份 8 MB 以内，合计 17 MB 以内。","最多可匯入 10 份檔案，每份 8 MB 以內，合計 17 MB 以內。","Selecciona hasta 10 archivos, 8 MB cada uno y 17 MB en total."));
    } else if (projectId) {
      void submit({project: projectId}).catch(e => setError((e as Error).message));
    } else {
      setChoosing(true);
    }
  }
  function openSource(source: TextMode, fileIndex?: number) {
    setMode(source);
    requestAnimationFrame(() => {
      const target = fileIndex === undefined ? editor.current : fileList.current?.children[fileIndex];
      if (target instanceof HTMLElement) target.focus();
    });
  }
  const sampleProduct = d.catalog[tableSku] ?? Object.values(d.catalog)[0];
  const sampleItem = sampleProduct ? productName(sampleProduct, d.locale) + " (" + sampleProduct.id + ")" : t("prep tables", "备餐台", "備餐檯", "mesas de preparación");
  const sampleLine = t(`Please quote 2 units of ${sampleItem}.`, `请报 2 件${sampleItem}的价格。`,
    `請報 2 件${sampleItem}的價格。`, `Solicito cotización para 2 unidades de ${sampleItem}.`);
  function fillSampleEmail() {
    const email = d.scenario?.live ? sampleLine : examples.manual.bodies[d.locale].join("\n");
    setTexts(current => ({...current, email}));
    if (!d.scenario?.live) {
      if (!subject.trim()) setSubject(examples.manual.subjects[d.locale]);
      if (!sender.trim()) setSender(examples.manual.sender);
    }
    openSource("email");
  }
  const emailRows = Math.min(12, Math.max(6, texts.email.split("\n").length + 1));
  return <div className={`so-workflow ${styles.purchase}`}><OrderSteps step={1}/><div className="so-page">
    <div className={`so-title ${styles.heading}`}><div><h1>{t(...labels.needs)}</h1>
      <p>{t("Paste an inquiry email or item list, upload a spreadsheet, or reorder from a previous quotation.", "粘贴询价邮件或商品清单、上传表格，也可以从历史报价复购。", "貼上詢價郵件或商品清單、上傳試算表，也可以從歷史報價回購。", "Pega un correo o una lista de productos, sube una hoja de cálculo o repite un pedido desde una cotización anterior.")}</p></div>{projectId&&<ProjectLink/>}</div>
    <div className="so-intake-grid"><section className="so-panel so-intake"><fieldset disabled={busy||!!submitted} className={styles.editor}>
      <div className="so-mode-tabs" role="tablist" aria-label={t("Input method","录入方式","輸入方式","Método de entrada")}>{(Object.keys(modes) as Mode[]).map(key=><button type="button" key={key} role="tab" aria-selected={mode===key} onClick={()=>setMode(key)}>{t(...modes[key])}</button>)}</div>
    {mode!=="reorder"&&<label className="so-field">{mode==="email"?t("Customer’s original email","客户询价邮件原文","客戶詢價郵件原文","Correo original del cliente"):t(...modes.list)}
      <textarea ref={editor} data-needs-text={mode} rows={mode==="email"?emailRows:6} maxLength={60000} value={texts[mode]} placeholder={mode==="email"?t("Paste the customer’s message, including the product list.","粘贴客户的邮件正文和商品清单。","貼上客戶的郵件內文及商品清單。","Pega el correo del cliente con su lista de productos."):"MET-WTH-2430 × 4"} onChange={e=>setTexts(v=>({...v,[mode]:e.target.value}))}/></label>}
    {mode==="email"&&<details className={`so-file-under ${styles.metadata}`}>
      <summary><ChevronRight size={15}/>{t("Email details (optional)", "邮件信息（选填）", "郵件資訊（選填）", "Datos del correo (opcionales)")}</summary>
      <div><label>{t("Subject","邮件主题","郵件主旨","Asunto")}<input data-needs-subject maxLength={180} value={subject} onChange={e=>setSubject(e.target.value)}/></label>
      <label>{t("Sender","发件人","寄件人","Remitente")}<input data-needs-sender maxLength={80} value={sender} onChange={e=>setSender(e.target.value)}/></label></div>
    </details>}
    {mode==="list"&&<div><label className="so-upload"><Upload size={19}/>{t("Choose Excel or CSV files","选择 Excel 或 CSV 文件","選擇 Excel 或 CSV 檔案","Elegir archivos Excel o CSV")}<input multiple type="file" data-needs-files accept=".xls,.xlsx,.xlsm,.csv" onChange={e=>{const next=Array.from(e.target.files||[]);setFiles(v=>[...v,...next]);e.target.value=""}}/></label>
      {files.length>0&&<ul ref={fileList} className={styles.files}>{files.map((file,i)=><li key={i} tabIndex={-1}><FileSpreadsheet size={16}/><span>{file.name}</span>
        <button type="button" aria-label={t("Remove","移除","移除","Quitar")+" "+file.name} onClick={()=>setFiles(v=>v.filter((_,j)=>j!==i))}><X size={14}/></button></li>)}</ul>}
    </div>}
    {mode==="reorder"&&<div className="so-reorder"><label className="so-field">{t("Previous quotation","选择历史报价","選擇歷史報價","Cotización anterior")}<select data-reorder value={reorder} onChange={e=>setReorder(e.target.value)}><option value="">—</option>{d.data.quotes.map(q=><option key={q.id} value={q.id}>{q.name} · {q.id}</option>)}</select></label>
      {previous&&<>{previous.rows.map(row=><p key={row.product}>{row.product} × {row.qty}</p>)}<button onClick={()=>addProducts(previous.rows)}><Plus size={14}/>{t("Add quotation items","将报价商品加入购物车","將報價商品加入購物車","Añadir productos de la cotización")}</button></>}</div>}
    </fieldset></section>
    <RequestSummary projectId={projectId} sources={sources} cart={draft.cart} busy={busy||!!submitted}
      samplePreview={d.scenario?.live ? sampleLine : examples.manual.subjects[d.locale]} onSample={fillSampleEmail}
      onAdd={id => addProducts([{product:id, qty:1}])}
      onQuantity={(key, qty) => setDraft(current => withQuantity(current, key, qty))}
      onRemove={key => setDraft(current => ({...current, cart:current.cart.filter(row => row.key !== key)}))}/>
    </div>
    {error&&<p role="alert" className="lx-form-error">{error}</p>}</div>
    <OrderFooter next={submitted?t("Open saved request","打开已提交的需求","開啟已提交的需求","Abrir solicitud guardada"):hasSource?t("Read and review inquiry","识别并核对需求","辨識並核對需求","Leer y revisar la consulta"):t("Next: choose options","下一步：选配材质","下一步：選配材質","Siguiente: elegir opciones")} disabled={!canSubmit} busy={busy} busyLabel={!submitted&&hasSource?t("Reading your request…","正在读取采购需求…","正在讀取採購需求…","Leyendo la solicitud…"):undefined} onNext={continueRequest}/>
    {choosing&&<ProjectPicker entry="needs" confirmLabel={t("Submit request","提交采购需求","提交採購需求","Enviar solicitud")}
      onClose={()=>setChoosing(false)} onConfirm={submit}/>}</div>
}
