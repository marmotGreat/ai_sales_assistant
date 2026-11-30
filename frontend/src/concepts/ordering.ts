import { combined, type CartRow, type Catalog, type FloorPlan, type Product } from "../lib/model";
import { useDesk, type Desk } from "./context";
import { inSource, type Buyer, type DemoQuote, type Inquiry, type Locale, type OrderDraft, type OrderLine, type Text } from "./model";
import { demands, sources, type Demand } from "./sources";

export const buyerTypes: Record<Buyer,{rate:number;label:Text}> = {
  restaurant:{rate:10,label:["Restaurant owner","餐厅业主","餐廳業主","Propietario de restaurante"]},
  contractor:{rate:18,label:["Contractor or designer","承包商或设计师","承包商或設計師","Contratista o diseñador"]},
  group:{rate:22,label:["Multi-location group","连锁餐饮集团","連鎖餐飲集團","Grupo con varias sedes"]},
  dealer:{rate:30,label:["Equipment dealer","设备经销商","設備經銷商","Distribuidor de equipos"]},
};
export const blankOrder=():OrderDraft=>({buyer:"restaurant",cart:[]});
export const rateFor=(draft:OrderDraft)=>draft.discountOverride??buyerTypes[draft.buyer].rate;
export const lineNet=(unit:number,qty:number,discount:number)=>Math.round(unit*(100-discount)/100)*qty;
export function quoteTotal(rows:DemoQuote["rows"],discount:number){
  return rows.reduce((sum,r)=>sum+lineNet(r.unit,r.qty,discount),0);
}
export function consolidate(rows:CartRow[]):CartRow[]{
  const counts=new Map<string,number>();
  for(const row of rows)counts.set(row.product,(counts.get(row.product)??0)+row.qty);
  return Array.from(counts,([product,qty])=>({product,qty})).sort((a,b)=>a.product.localeCompare(b.product));
}

export function orderFromQuote(quote:DemoQuote):OrderDraft{
  return quote.order?{...quote.order,quoteId:quote.id}:{
    quoteId:quote.id,buyer:quote.buyer??"restaurant",
    discountOverride:quote.buyer&&buyerTypes[quote.buyer].rate===quote.discount?undefined:quote.discount,
    cart:quote.rows.map(({product,qty})=>({key:product,requested:product,product,qty})),
  };
}
export function withQuantity(order:OrderDraft,key:string,qty:number):OrderDraft{
  return {...order,cart:order.cart.map(line=>line.key===key?{...line,qty}:line)};
}
export function priceDraft(quote:DemoQuote,order:OrderDraft,catalog:Catalog):DemoQuote{
  const prices=new Map(quote.rows.map(r=>[r.product,r.unit]));
  const rows=consolidate(order.cart).map(row=>({...row,unit:prices.get(row.product)??catalog[row.product]?.priceCents??0}));
  const discount=rateFor(order);
  return {...quote,order,rows,discount,buyer:order.discountOverride===undefined?order.buyer:undefined,
    total:quoteTotal(rows,discount),verification:undefined,needsCheck:true};
}
export function orderFromLayout(plan:FloorPlan):OrderDraft {
  const cart=combined({cart:[],items:plan.items}).map(row=>({...row,key:row.product,requested:row.product}));
  return {buyer:"restaurant",discountOverride:0,cart};
}
export function useOrder(inquiry:string){
  const d=useDesk();
  const quote=d.data.quotes.find(v=>v.parent===inquiry);
  const layout=d.list.find(q=>q.id===inquiry)?.floorPlan;
  const draft=d.data.orders?.[inquiry]??(quote?orderFromQuote(quote):layout?orderFromLayout(layout):blankOrder());
  function update(change:(current:OrderDraft)=>OrderDraft){
    d.setData(prev=>{
      const order=change(prev.orders?.[inquiry]??draft);
      const quotes=order.quoteId?prev.quotes.map(q=>q.id===order.quoteId&&q.parent===inquiry&&!q.sent?priceDraft(q,order,d.catalog):q):prev.quotes;
      return {...prev,orders:{...prev.orders,[inquiry]:order},quotes};
    });
  }
  return {draft,update,updateQty:(key:string,qty:number)=>update(old=>withQuantity(old,key,qty)),
    remove:(key:string)=>update(old=>({...old,cart:old.cart.filter(line=>line.key!==key)}))};
}
export function mergeRecognized(cart:OrderLine[],items:Demand[]){
  const lines=new Map(cart.map(row=>[row.key,row]));
  for(const item of items){
    if(!item.qty||!item.product)continue;
    const previous=lines.get(item.key);
    lines.set(item.key,{key:item.key,requested:item.product,product:previous?.requested===item.product?previous.product:item.product,qty:item.qty});
  }
  return [...lines.values()];
}
export async function recordReview(d:Desk,q:Inquiry,items:Demand[]){
  const original=new Map(demands(sources(q),{},d.catalog).map(i=>[i.key,i]));
  const history=d.workspace.history[q.id]||[];
  const fields=items.flatMap(item=>{
    const first=original.get(item.key),ev=item.evidence[0];
    const rows:{item:string;field:string;proposed:string|number|null;confirmed:string|number;anchor:typeof ev.at}[]=[];
    if(item.product)rows.push({item:item.key,field:"sku",proposed:first?.product||null,confirmed:item.product,anchor:ev.at});
    if(item.qty&&!history.some(h=>h.action==="answer"&&h.after.startsWith(item.key+" × ")))
      rows.push({item:item.key,field:"qty",proposed:first?.qty??null,confirmed:item.qty,anchor:ev.qtyAt});
    return rows;
  });
  if(fields.length){
    const {added}=await d.api<{added:number}>("review-fields",{inquiry:q.id,fields});
    const lastReply=d.scenario?.mail?.byInquiry[q.id]?.stamp;
    if(!added && lastReply && !history.some(e=>e.action==="reviewFields"&&e.when>=lastReply)){
      const when=Date.now();
      d.setData(prev=>{
        const events=prev.history[q.id]||[];
        if(events.some(e=>e.action==="reviewFields"&&e.when>=lastReply))return prev;
        return {...prev,history:{...prev.history,[q.id]:[...events,{action:"reviewFields",when,actor:q.owner,before:q.id,after:String(fields.length)}]}};
      });
    }
    await d.refresh();
  }
}

export { categoryName } from "../lib/productText";
const materials:Record<string,Text>={
  WTH:["304 stainless top, 16 ga. · 430 stainless undershelf","304 不锈钢台面 16 Ga. · 430 不锈钢底板","304 不鏽鋼檯面 16 Ga. · 430 不鏽鋼底板","Tapa de acero 304, cal. 16 · estante de acero 430"],
  WT:["430 stainless top & undershelf, 18 ga.","430 不锈钢台面与底板 18 Ga.","430 不鏽鋼檯面與底板 18 Ga.","Tapa y estante de acero 430, cal. 18"],
  WTE:["430 stainless top, 18 ga. · galvanized undershelf","430 不锈钢台面 18 Ga. · 镀锌底板","430 不鏽鋼檯面 18 Ga. · 鍍鋅底板","Tapa de acero 430, cal. 18 · estante galvanizado"],
  sink:["304 stainless sink top & bowl, 20 ga.","304 不锈钢池面与盆体 20 Ga.","304 不鏽鋼槽面與槽體 20 Ga.","Cubierta y cuba de acero 304, cal. 20"],
};
const workTable=/^MET-(WT|WTH|WTE)-(\d+)$/;
export function materialDescription(product:Product,locale:Locale){
  const family=product.sku.match(workTable)?.[1]||(product.sku.startsWith("MET-WTHB-")?"WTH":product.sku==="MET-UBS-118"?"sink":"");
  return materials[family]?inSource(locale,...materials[family]):inSource(locale,"Catalog specification","目录标准配置","目錄標準配置","Especificación de catálogo");
}
export function materialChoices(product:Product,catalog:Catalog){
  const match=product.sku.match(workTable);
  if(!match)return [product];
  return Object.values(catalog).filter(p=>p.sku.match(workTable)?.[2]===match[2]&&p.widthIn===product.widthIn&&p.depthIn===product.depthIn&&p.heightIn===product.heightIn);
}
