import { useEffect, useRef, useState } from "react";
import { Check, CircleDashed, CircleHelp, Database, RefreshCw, TriangleAlert } from "lucide-react";
import { usd, type CartRow } from "../lib/model";
import { useDesk, type Desk } from "./context";
import { useText, type CheckBatch, type CheckRow, type Text } from "./model";
import { productName, productUse, categoryName } from "../lib/productText";
import { dateInShanghai } from "./shortages";
import { latestSupplierAvailability } from "./supplierMail";
import { SupplierInquiry } from "./SupplierInquiry";
import { consolidate } from "./ordering";

export const checkStatus:Record<CheckRow["status"],Text>={
  pending:["Checking","查询中","查詢中","Consultando"],
  available:["In stock","有登记现货","有登記現貨","Disponible"],
  short:["Partial stock","库存不足","庫存不足","Stock parcial"],
  out:["Out of stock","缺货","缺貨","Agotado"],
  unknown:["Stock unknown","库存未知","庫存未知","Stock desconocido"],
  unavailable:["Lookup failed","查询失败","查詢失敗","Consulta fallida"],
};
export async function queryRows(api:Desk["api"],project:string,inquiry:string,rows:CartRow[],fresh:boolean,onUpdate?:(b:CheckBatch)=>void,alive:()=>boolean=()=>true){
  let current=await api<CheckBatch>("check",{project,inquiry,rows:consolidate(rows),fresh});
  if(alive())onUpdate?.(current);
  while(current.done<current.total&&alive()){
    await new Promise(resolve=>setTimeout(resolve,240));
    if(!alive())break;
    current=await api<CheckBatch>("check",undefined,"&job="+encodeURIComponent(current.id));
    if(alive())onUpdate?.(current);
  }
  return current;
}
export function differences(old:CheckBatch|undefined,next:CheckBatch){
  if(!old)return [];
  return next.rows.filter(r=>{const p=old.rows.find(x=>x.product===r.product);return !p||p.unit!==r.unit||p.onHand!==r.onHand||p.eta!==r.eta||p.status!==r.status;});
}
function StockItem({row}:{row:CheckRow}) {
  const d=useDesk(),t=useText();
  const product=d.catalog[row.product],pending=row.status==="pending";
  const supplier=d.workspace.manufacturers.find(m=>m.id===d.workspace.productManufacturers[row.product]);
  const unknown=pending?"…":t("Unknown","未知","未知","Desconocido");
  const use=product&&productUse(product,d.locale);
  const low=row.status==="short"||row.status==="out";
  const prior=low?latestSupplierAvailability(d.data.supplierThreads??{},row.product,supplier?.id):undefined;
  const Icon=low?TriangleAlert:pending?CircleDashed:row.status==="available"?Check:CircleHelp;
  const fmt=(stamp:number)=>dateInShanghai(stamp,d.locale,{year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  return <article className="lx-stock-card" data-checked-product={row.product} data-stock-status={row.status}>
    <header><div>{product&&<small>{categoryName(product.category,d.locale)}</small>}
      <h4>{product?productName(product,d.locale):row.product}</h4></div>
      <span className="lx-stock-state"><Icon size={14} aria-hidden="true"/>{t(...checkStatus[row.status])}</span></header>
    {product&&!product.roomMaterial&&product.detail&&product.detail!==use&&<p className="lx-stock-description">{product.detail}</p>}
    {product&&<p className="lx-stock-description">{use}{product.widthIn&&product.depthIn?" · "+product.widthIn+" × "+product.depthIn+" in":""}</p>}
    <div className="lx-stock-model">Model ID <b>{product?.sku??row.product}</b></div>
    <dl className="lx-stock-values">
      <div><dt>{t("Requested","需求量","需求量","Solicitado")}</dt><dd>{row.qty}</dd></div>
      <div><dt>{t("On hand","登记在库","登記在庫","En inventario")}</dt><dd data-on-hand>{row.onHand??unknown}</dd></div>
      <div><dt>{t("Shortage","缺口","缺口","Faltante")}</dt><dd data-stock-gap>{row.onHand==null?unknown:Math.max(0,row.qty-row.onHand)}</dd></div>
      <div><dt>{t("Unit price","单价","單價","Precio unitario")}</dt><dd>{row.unit==null?unknown:usd(row.unit)}</dd></div>
    </dl>
    {supplier&&<div className="lx-stock-supplier"><span>{t("Supplier","供应商","供應商","Proveedor")}</span><b>{supplier.name}</b></div>}
    {prior&&<p data-supplier-availability><strong>{prior.name}</strong>
      {prior.answer.available!==null&&<> · {t("Available","可供","可供","Disponibles")} {prior.answer.available}</>}
      {prior.answer.availableOn&&<> · {t("Expected availability","预计有货","預計有貨","Disponibilidad prevista")} {prior.answer.availableOn}</>}
      {prior.answer.eta&&<> · {t("Estimated arrival","预计到货","預計到貨","Entrega estimada")} {prior.answer.eta}</>}</p>}
    <dl className="lx-stock-dates">
      <div><dt>{t("Stock updated","库存更新","庫存更新","Stock actualizado")}</dt><dd>{row.changed?fmt(row.changed):unknown}</dd></div>
      <div><dt>{t("Checked","核验时间","核驗時間","Verificado")}</dt><dd>{row.checked?fmt(row.checked):"…"}</dd></div>
      {row.eta&&<div><dt>{t("Expected arrival","预计到货","預計到貨","Llegada prevista")}</dt>
        <dd data-stock-eta>{row.eta}</dd></div>}
    </dl>
  </article>;
}

export function Verification({inquiry,rows,project,onReady}:{inquiry:string;rows:CartRow[];project:string;onReady?:(b:CheckBatch|null)=>void}){
  const d=useDesk(),t=useText(),[value,setValue]=useState<CheckBatch|null>(null),[err,setErr]=useState(""),[nonce,setNonce]=useState(0);
  const listener=useRef(onReady);listener.current=onReady;
  const stamp=JSON.stringify(consolidate(rows));
  useEffect(()=>{let live=true;setValue(null);setErr("");listener.current?.(null);
    const lines=JSON.parse(stamp) as CartRow[];
    if(!lines.length||!project)return;
    const timer=window.setTimeout(()=>{
      void queryRows(d.api,project,inquiry,lines,nonce>0,b=>{setValue(b);if(b.done===b.total)listener.current?.(b);},()=>live)
        .catch(e=>{if(live)setErr((e as Error).message)});
    },180);
    return ()=>{live=false;clearTimeout(timer)};
  },[d.api,project,inquiry,stamp,nonce]);
  const total=value?.total||rows.length,done=value?.done||0;
  return <section className="lx-verification" data-verification><div className="lx-check-heading"><div><div className="lx-eyebrow"><Database size={13}/>{t("Local data source","本地业务数据源","本機業務資料來源","Fuente de datos local")}</div><h3>{t("Stock Check","商品、价格与库存核验","商品、價格與庫存核驗","Verificar producto, precio y stock")}</h3></div><button disabled={!rows.length||(!!value&&done<total&&!err)} onClick={()=>setNonce(n=>n+1)}><RefreshCw size={14}/>{t("Recheck","重新查询","重新查詢","Volver a consultar")}</button></div>
    <div className="lx-check-count" aria-live="polite"><b>{done} / {total}</b><small>{t("rows returned","行已返回","列已返回","líneas respondidas")}</small></div>
    <progress value={done} max={total||1} aria-label={t("Verification progress","实时核验进度","即時核驗進度","Progreso de verificación")}/>
    <div className="lx-stock-items">{value?.rows.map(row=><StockItem key={row.product} row={row}/>)}</div>
    <SupplierInquiry key={JSON.stringify([project,inquiry])} project={project} inquiry={inquiry} job={value?.id??""} rows={value?.rows??[]} ready={!!value&&done===total} onStockChanged={()=>setNonce(n=>n+1)}/>
    {!rows.length&&<small>{t("Confirm a product and quantity to start the check.","确认至少一个型号与数量即可开始查询。","確認至少一個型號與數量即可開始查詢。","Confirma un producto y cantidad para consultar.")}</small>}
    {err&&<p role="alert">{t("Lookup interrupted","查询中断","查詢中斷","Consulta interrumpida")} · {err}</p>}
    <small>{t("Stock and arrival dates reflect the latest inventory record.","库存和到货日期取自最新登记。","庫存與到貨日期取自最新登記。","Existencias y fechas de llegada según el último registro.")}{value?.rows.find(r=>r.changed)&&" "+t("Last source update","源数据最近更新","來源資料最近更新","Última actualización")+": "+new Date(Math.max(...value.rows.map(r=>r.changed||0))).toLocaleString(d.locale)}</small></section>
}
