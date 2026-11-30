import { useRef, useState } from "react";
import { Plus, Search, Upload } from "lucide-react";
import { findProducts, usd } from "../lib/model";
import { productName, productUse } from "../lib/productText";
import { useDesk } from "./context";
import { OrderFooter, OrderSteps } from "./OrderParts";
import { ProjectLink } from "./ProjectGate";
import { blankOrder } from "./ordering";
import { fileBytes } from "./sources";
import { labels, useText, type OrderDraft, type OrderLine, type Text } from "./model";
import examples from "../../../shared/inquiry-emails.json";

const modes={
  email:["Paste an email","粘贴询价邮件","貼上詢價郵件","Pegar un correo"],
  describe:["Describe it","描述需求","描述需求","Describir la solicitud"],
  search:["Find a product","搜索商品","搜尋商品","Buscar productos"],
  list:["Paste or upload a list","粘贴或导入清单","貼上或匯入清單","Pegar o importar una lista"],
  reorder:["Reorder","历史复购","歷史回購","Repetir un pedido"],
} satisfies Record<string,Text>;
type Mode=keyof typeof modes;
export function NeedsPage({openLakeside=false}:{openLakeside?:boolean}){
  const d=useDesk(),t=useText(),[mode,setMode]=useState<Mode>("email");
  const [subject,setSubject]=useState(openLakeside?examples.manual.subjects.en:""),[sender,setSender]=useState(openLakeside?examples.manual.sender:"");
  const [texts,setTexts]=useState(()=>({email:openLakeside?examples.manual.bodies.en.join("\n"):"",describe:"",list:""}));
  const [files,setFiles]=useState<File[]>([]),[draft,setDraft]=useState<OrderDraft>(blankOrder);
  const [search,setSearch]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),lock=useRef(false);
  const [reorder,setReorder]=useState("");
  const hasSource=Object.values(texts).some(v=>v.trim())||files.length>0;
  const canSubmit=hasSource||draft.cart.length>0;
  const previous=d.data.quotes.find(q=>q.id===reorder);
  const products=findProducts(Object.values(d.catalog),search).slice(0,12);
  function addProducts(rows:{product:string;qty:number}[]){
    setDraft(v=>{
      const cart=new Map(v.cart.map(r=>[r.product,r]));
      for(const r of rows){if(d.catalog[r.product])cart.set(r.product,{key:r.product,requested:r.product,product:r.product,qty:Math.min(999999,r.qty+(cart.get(r.product)?.qty||0))});}
      return {...v,cart:[...cart.values()]};
    });
  }
  async function submit(toOptions=false){
    if(lock.current||!canSubmit)return;lock.current=true;setBusy(true);setError("");
    try{
      if(files.length>10||files.some(f=>f.size>8_000_000)||files.reduce((sum,f)=>sum+f.size,0)>17_000_000)
        throw Error(t("Select up to 10 workbooks, 8 MB each and 17 MB total.","最多可导入 10 份文件，每份 8 MB 以内，合计 17 MB 以内。","最多可匯入 10 份檔案，每份 8 MB 以內，合計 17 MB 以內。","Selecciona hasta 10 archivos, 8 MB cada uno y 17 MB en total."));
      const notes=(["describe","list"] as const).filter(k=>texts[k].trim()).map(k=>({name:t(...modes[k]),text:texts[k]}));
      const picked=draft.cart.map(r=>r.product+" × "+r.qty).join("\n");
      const attachments=await Promise.all(files.map(async f=>({name:f.name,bytes:await fileBytes(f)})));
      const first=[texts.email,texts.describe,texts.list].find(x=>x.trim())?.trim().split(/\r?\n/)[0];
      const result=await d.api<{id:string;project:string}>("import",{
        project:d.project.id,
        subject:subject.trim()||first?.slice(0,160)||files[0]?.name||previous?.name||draft.cart[0]?.product,
        sender:sender.trim(),text:texts.email,notes:hasSource?notes:[{name:t("Selected products","已选商品","已選商品","Productos elegidos"),text:picked}],files:attachments,
      });
      // Goods selected from the catalog in addition to an original document have their own cart lines.
      const cart:OrderLine[]=draft.cart.map(r=>({...r,key:hasSource?"manual:"+r.key:r.key}));
      d.setData(prev=>({...prev,orders:{...prev.orders,[result.id]:{...draft,cart}}}));
      await d.refresh();d.openProject(result.project,toOptions&&!hasSource&&cart.length?"options":"order",result.id);
    }catch(e){setError((e as Error).message)}finally{lock.current=false;setBusy(false)}
  }
  function fillSampleEmail(){
    setTexts(v=>({...v,email:examples.manual.bodies[d.locale].join("\n")}));
    if(!subject.trim())setSubject(examples.manual.subjects[d.locale]);
    if(!sender.trim())setSender(examples.manual.sender);
  }
  const editMode=mode==="email"||mode==="describe"||mode==="list"?mode:null;
  return <div className="so-workflow"><OrderSteps step={1}/><div className="so-page"><div className="so-title"><h1>{t(...labels.needs)}</h1><ProjectLink/></div>
    <div className="so-intake-grid"><div><section className="so-panel so-intake"><div className="so-mode-tabs" role="tablist" aria-label={t("Input method","录入方式","輸入方式","Método de entrada")}>{(Object.keys(modes) as Mode[]).map(key=><button key={key} role="tab" aria-selected={mode===key} onClick={()=>setMode(key)}>{t(...modes[key])}</button>)}</div>
    {editMode&&<label className="so-field">{mode==="email"?t("Customer’s original email","客户询价邮件原文","客戶詢價郵件原文","Correo original del cliente"):t(...modes[editMode])}
      <textarea data-needs-text={editMode} rows={editMode==="email"&&texts.email?12:6} maxLength={60000} value={texts[editMode]} placeholder={mode==="email"?t("Paste the customer’s message, including the product list.","粘贴客户的邮件正文和商品清单。","貼上客戶的郵件內文及商品清單。","Pega el correo del cliente con su lista de productos."):mode==="describe"?t("For example, 2 heavy-duty work tables","例如，2 台重型工作台","例如，2 臺重型工作檯","Por ejemplo, 2 mesas de trabajo reforzadas"):"MET-WTH-2430 × 4"} onChange={e=>setTexts(v=>({...v,[editMode]:e.target.value}))}/></label>}
    {mode==="email"&&!d.scenario?.live&&<button disabled={!!texts.email} onClick={fillSampleEmail}>{t("Try a sample email","试用示例邮件","試用範例郵件","Probar un correo de ejemplo")}</button>}
    {mode==="list"&&<div className="so-files"><label className="so-upload"><Upload size={19}/>{t("Choose Excel files","选择 Excel 文件","選擇 Excel 檔案","Elegir archivos Excel")}<input multiple type="file" data-needs-files accept=".xls,.xlsx,.xlsm,.csv" onChange={e=>{const next=Array.from(e.target.files||[]);setFiles(v=>[...v,...next]);e.target.value=""}}/></label>{files.map((f,i)=><button key={i} onClick={()=>setFiles(v=>v.filter((_,j)=>j!==i))}>{f.name} ×</button>)}</div>}
    {mode==="search"&&<><label className="lx-search"><Search size={15}/><input autoFocus aria-label={t("Model or description","型号或描述","型號或描述","Modelo o descripción")} placeholder={t("Model ID or description","输入型号或商品描述","輸入型號或商品描述","Modelo o descripción")} value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <div className="so-search-list">{products.map(p=><div key={p.id}><span><b>{productName(p,d.locale)}</b><small>{p.id} · {productUse(p,d.locale)}</small></span><strong>{usd(p.priceCents)}</strong><button data-manual-add={p.id} onClick={()=>addProducts([{product:p.id,qty:1}])} aria-label={t("Add","添加","新增","Añadir")+" "+p.id}><Plus size={15}/></button></div>)}{!products.length&&<p>{t("No matching products.","没有匹配的商品。","未找到相符商品。","Sin resultados.")}</p>}</div></>}
    {mode==="reorder"&&<div className="so-reorder"><label className="so-field">{t("Previous quotation","选择历史报价","選擇歷史報價","Cotización anterior")}<select data-reorder value={reorder} onChange={e=>setReorder(e.target.value)}><option value="">—</option>{d.data.quotes.map(q=><option key={q.id} value={q.id}>{q.name} · {q.id}</option>)}</select></label>
      {previous&&<>{previous.rows.map(row=><p key={row.product}>{row.product} × {row.qty}</p>)}<button onClick={()=>addProducts(previous.rows)}><Plus size={14}/>{t("Add quotation items","将报价商品加入购物车","將報價商品加入購物車","Añadir productos de la cotización")}</button></>}</div>}
    {!!draft.cart.length&&<div className="so-picked-products"><h3>{t("Selected products","已选商品","已選商品","Productos elegidos")}</h3>
      {draft.cart.map(row=><div key={row.key}><span>{row.product} × {row.qty}</span><button type="button" aria-label={t("Remove","移除","移除","Quitar")+" "+row.product} onClick={()=>setDraft(v=>({...v,cart:v.cart.filter(r=>r.key!==row.key)}))}>×</button></div>)}</div>}
    </section></div><div>
    <section className="so-panel so-file-under"><header><h2>{t("Inquiry details","询价信息","詢價資訊","Datos de la consulta")}</h2></header>
    <label>{t("Subject (optional)","邮件主题（选填）","郵件主旨（選填）","Asunto (opcional)")}<input data-needs-subject maxLength={180} value={subject} onChange={e=>setSubject(e.target.value)}/></label>
    <label>{t("Sender (optional)","发件人（选填）","寄件人（選填）","Remitente (opcional)")}<input maxLength={80} value={sender} onChange={e=>setSender(e.target.value)}/></label></section></div></div>
    {error&&<p role="alert" className="lx-form-error">{error}</p>}</div>
    <OrderFooter next={hasSource?t("Read and review inquiry","识别并核对需求","辨識並核對需求","Leer y revisar la consulta"):t("Next: choose options","下一步：选配材质","下一步：選配材質","Siguiente: elegir opciones")} disabled={!canSubmit} busy={busy} busyLabel={hasSource?t("Reading your request…","正在读取采购需求…","正在讀取採購需求…","Leyendo la solicitud…"):undefined} onNext={()=>void submit(true)}/></div>
}
