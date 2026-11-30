import { combined, lineNet, type CartRow, type Catalog, type FloorPlan } from "../lib/model";
import { useDesk, type Desk } from "./context";
import type { Buyer, DemoQuote, Inquiry, OrderDraft, OrderLine, Text } from "./model";
import { demands, sources, type Demand } from "./sources";

export const buyerTypes: Record<Buyer,{rate:number;label:Text}> = {
  restaurant:{rate:10,label:["Restaurant owner","餐厅业主","餐廳業主","Propietario de restaurante"]},
  contractor:{rate:18,label:["Contractor or designer","承包商或设计师","承包商或設計師","Contratista o diseñador"]},
  group:{rate:22,label:["Multi-location group","连锁餐饮集团","連鎖餐飲集團","Grupo con varias sedes"]},
  dealer:{rate:30,label:["Equipment dealer","设备经销商","設備經銷商","Distribuidor de equipos"]},
};
export const blankOrder=():OrderDraft=>({buyer:"restaurant",cart:[]});
export const rateFor=(draft:OrderDraft)=>draft.discountOverride??buyerTypes[draft.buyer].rate;
export { lineNet };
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
  return {...blankOrder(),cart};
}
function keepActiveRows(order:OrderDraft, edits:Record<string,unknown>|undefined):OrderDraft {
  if (!edits) return order;
  const cart=order.cart.filter(line=>edits["row:"+line.key]!==false);
  return cart.length===order.cart.length ? order : {...order,cart};
}
export function useOrder(inquiry:string){
  const d=useDesk();
  const quote=d.data.quotes.find(v=>v.parent===inquiry);
  const layout=d.list.find(q=>q.id===inquiry)?.floorPlan;
  const edits=d.workspace.edits[inquiry];
  const draft=keepActiveRows(d.data.orders?.[inquiry]??(quote?orderFromQuote(quote):layout?orderFromLayout(layout):blankOrder()),edits);
  function update(change:(current:OrderDraft)=>OrderDraft){
    d.setData(prev=>{
      const order=change(keepActiveRows(prev.orders?.[inquiry]??draft,edits));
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
    if(item.manual)return [];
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
