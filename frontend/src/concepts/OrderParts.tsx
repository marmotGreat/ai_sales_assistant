import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, Check, Minus, Plus, ShoppingCart, X } from "lucide-react";
import { usd } from "../lib/model";
import { useDesk } from "./context";
import { labels, useText, type Buyer, type OrderDraft } from "./model";
import { productName } from "../lib/productText";
import { buyerTypes, lineNet, rateFor } from "./ordering";
import { LoadingState } from "./LoadingState";
import { RoomSteps } from "./RoomSteps";
import { StepBack } from "./StepBack";
import { ProjectLink } from "./ProjectPicker";
import styles from "./PurchaseRequest.module.css";

export function OrderSteps({step,inquiry,projectId,canChoose=false,onQuote}:{step:1|2|3|4;inquiry?:string;projectId?:string;canChoose?:boolean;onQuote?:()=>void}){
  const d=useDesk(),t=useText();
  const source=d.list.find(q=>q.id===inquiry&&q.floorPlan);
  if(source) return <><header className="lx-room-head"><h1>{t(...labels.room)}</h1></header>
    <RoomSteps current={step===4?5:step===3?4:step===2?3:2} actions={{
      1:()=>d.openRoom("setup",source.projectId,source.id),2:()=>d.openRoom("layout",source.projectId,source.id),
      3:()=>d.go("options",source.id),4:step>=3||canChoose?()=>d.go("verification",source.id):undefined,5:onQuote
    }}/></>;
  const steps=[
    {name:t(...labels.order),select:()=>d.go(inquiry?"order":"needs",inquiry)},
    {name:t(...labels.options),select:inquiry&&(step>1||canChoose)?()=>d.go("options",inquiry):undefined},
    {name:t(...labels.verification),select:inquiry&&step>=2&&(canChoose||step===4)?()=>d.go("verification",inquiry):undefined},
    {name:t("Quotation","报价单","報價單","Cotización"),select:onQuote},
  ];
  return <>
    {step < 4 && (!inquiry || d.orderEntry==="needs") && <header className={`${styles.heading} lx-print-hide`}>
      <div className="so-page lx-room-title"><h1>{t(...labels.needs)}</h1>{projectId && <ProjectLink/>}</div>
    </header>}
    <nav className="so-steps" data-order-steps aria-label={t("Order steps","订单步骤","訂單步驟","Pasos del pedido")}>{steps.map(({name,select},i)=><button key={i} type="button" data-order-step={i+1} aria-current={step===i+1?"step":undefined} disabled={i+1===step||!select} onClick={select}><i>{i+1<step?<Check size={14}/>:i+1}</i><span>{name}</span></button>)}</nav>
  </>;
}
export function OrderFooter({next,disabled,busy,busyLabel,onNext,showBack=true}:{next:string;disabled?:boolean;busy?:boolean;busyLabel?:string;onNext:()=>void;showBack?:boolean}){
  const t=useText();
  return <footer className="so-footer">{showBack && <StepBack/>}
    <button data-order-next className="lx-dark" aria-busy={!!busy} disabled={disabled||busy} onClick={onNext}>{busy?<LoadingState>{busyLabel||t("Working…","处理中…","處理中…","Procesando…")}</LoadingState>:<>{next}<ArrowRight size={16}/></>}</button></footer>
}
export function Buyers({draft,onChange}:{draft:OrderDraft;onChange:(b:Buyer)=>void}){
  const t=useText();
  return <section className="so-panel so-buyers"><header><h2>{t("Buyer discount","采购方折扣","採購方折扣","Descuento del comprador")}</h2><small>{t("Applied discount","本单折扣","本單折扣","Descuento aplicado")} {rateFor(draft)}%</small></header>
    <div>{(Object.entries(buyerTypes) as [Buyer,typeof buyerTypes[Buyer]][]).map(([key,v])=><button data-buyer={key} aria-pressed={draft.buyer===key&&draft.discountOverride===undefined} key={key} onClick={()=>onChange(key)}><b>{t(...v.label)}</b><small>{v.rate}% {t("off","折扣","折扣","de descuento")}</small></button>)}</div></section>
}
export function CartQuantity({value,label,disabled,onChange}:{value:number;label:string;disabled?:boolean;onChange:(n:number)=>void}){
  const t=useText(),[editing,setEditing]=useState<string|null>(null);
  function commit(raw:string){
    const n=Number(raw);
    if(Number.isSafeInteger(n)&&n>=1&&n<=999999&&n!==value)onChange(n);
  }
  return <div className="so-qty"><button type="button" aria-label={t("Decrease quantity","减少数量","減少數量","Reducir cantidad")} disabled={disabled||value<=1} onClick={()=>onChange(value-1)}><Minus size={12}/></button>
    <input aria-label={label} type="number" min={1} max={999999} disabled={disabled} value={editing??value}
      onChange={e=>{const raw=e.currentTarget.value;setEditing(raw);commit(raw)}}
      onBlur={()=>setEditing(null)}
      onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur()}}/>
    <button type="button" aria-label={t("Increase quantity","增加数量","增加數量","Aumentar cantidad")} disabled={disabled||value>=999999} onClick={()=>onChange(value+1)}><Plus size={12}/></button></div>
}
export function Cart({draft,prices,updateQty,remove,verified=false,disabled=false}:{
  draft:OrderDraft;prices?:(id:string)=>number|null;updateQty:(key:string,n:number)=>void;remove?:(key:string)=>void;
  verified?:boolean;disabled?:boolean;
}){
  const d=useDesk(),t=useText(),pct=rateFor(draft),price=(id:string)=>prices?prices(id):d.catalog[id]?.priceCents??null;
  const [narrow,setNarrow]=useState(false),dialog=useRef<HTMLDialogElement>(null),heading=useId();
  useEffect(()=>{
    const media=window.matchMedia("(max-width: 780px)");
    const sync=()=>setNarrow(media.matches);sync();
    media.addEventListener("change",sync);return ()=>media.removeEventListener("change",sync);
  },[]);
  const priced=draft.cart.every(row=>price(row.product)!=null);
  const gross=draft.cart.reduce((sum,r)=>sum+(price(r.product)??0)*r.qty,0);
  const net=draft.cart.reduce((sum,r)=>sum+lineNet(price(r.product)??0,r.qty,pct),0);
  const title=t("Your cart","购物车","購物車","Tu carrito"),count=draft.cart.reduce((sum,r)=>sum+r.qty,0);
  const cart=<aside className="so-panel so-cart" data-order-cart aria-labelledby={heading}><header><h2 id={heading}><ShoppingCart size={18}/>{title}</h2><small>{count} {t("units","件商品","件商品","unidades")}</small>
    {narrow&&<button type="button" data-close-cart aria-label={t("Close cart","关闭购物车","關閉購物車","Cerrar carrito")} onClick={()=>dialog.current?.close()}><X size={16}/></button>}</header>
    {draft.cart.length?<div className="so-cart-lines">{draft.cart.map(row=>{const p=d.catalog[row.product],unit=price(row.product);return <div data-cart-key={row.key} key={row.key}><div><b>{p?productName(p,d.locale):row.product}</b><small>{row.product} · {unit===null?"—":usd(unit)} / {t("unit","件","件","ud.")}</small></div>
      <CartQuantity value={row.qty} label={t("Cart quantity","购物车数量","購物車數量","Cantidad en carrito")+" "+row.key} disabled={disabled} onChange={n=>updateQty(row.key,n)}/>
      <b>{unit===null?"—":usd(unit*row.qty)}</b>{remove&&<button className="so-remove" disabled={disabled} aria-label={t("Remove","移除","移除","Quitar")+" "+row.key} onClick={()=>remove(row.key)}><X size={14}/></button>}</div>})}</div>:
      <p className="so-empty-cart">{t("Add recognized items or select a product to see your total.","加入识别到的商品或选取型号后，即可查看合计。","加入辨識到的商品或選取型號後，即可查看合計。","Añade productos reconocidos o elige un modelo para ver el total.")}</p>}
    <dl><div><dt>{verified?t("Verified subtotal","核验商品小计","核驗商品小計","Subtotal verificado"):prices?t("Estimated subtotal","预估小计","預估小計","Subtotal estimado"):t("Catalog subtotal","目录价小计","目錄價小計","Subtotal de catálogo")}</dt><dd data-cart-gross>{priced?usd(gross):"—"}</dd></div>
    <div><dt>{t("Buyer discount","采购方折扣","採購方折扣","Descuento")} · {pct}%</dt><dd>{priced?"−"+usd(gross-net):"—"}</dd></div>
    <div className="so-total"><dt>{verified?t("Merchandise total","商品合计","商品合計","Total de productos"):t("Estimated total","预估商品合计","預估商品合計","Total estimado")}</dt><dd data-cart-net>{priced?usd(net):"—"}</dd></div></dl>
    <small>{t("Freight quoted separately.","运费另计。","運費另計。","Transporte por separado.")}</small></aside>;
  if(!narrow)return cart;
  return <div className="so-mobile-cart"><button type="button" data-open-cart aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>
    <ShoppingCart size={16}/>{title} · {count}</button>
    <dialog ref={dialog} aria-labelledby={heading} onClick={e=>{if(e.target===dialog.current)dialog.current?.close()}}>{cart}</dialog></div>;
}
