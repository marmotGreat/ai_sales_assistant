import type { Manufacturer, SupplierAnswer, SupplierLine, SupplierReply, SupplierThread, WorkspaceData } from "./model";

export const DAY = 86400000;
const shanghaiOffset = 8 * 3600000;
export const businessDay = (ms:number) => Math.floor((ms + shanghaiOffset)/DAY)*DAY - shanghaiOffset;
export const dateInShanghai = (ms:number,locale:string,options:Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale,{...options,timeZone:"Asia/Shanghai"}).format(ms);

export type ShortageCheck = SupplierLine & {project:string;inquiry:string;checked:number;manufacturerId?:string|null};
type OrderGap = SupplierLine & {project:string;inquiry:string;stamp:number};
export type ShortageStage = "unasked"|"waiting"|"replied";
export type ShortageFilter = "all"|ShortageStage|"closed";
export type ShortagePeriod = "today"|"week"|"month"|"history";
export type ShortageRow = {
  key:string;day:number;product:string;manufacturer?:Manufacturer;tentative:boolean;
  stage:ShortageStage;orders:Map<string,OrderGap>;available:number|null;ship:string;eta:string;
  threadId:string;replyId:string;updated:number;unmatched:boolean;
};
type MailEvent = {stamp:number;threadId:string;thread:SupplierThread;line:SupplierLine;reply?:SupplierReply;answer?:SupplierAnswer};
export const orderKey=(project:string,inquiry:string)=>JSON.stringify([project,inquiry]);
const orderSku=(day:number,project:string,inquiry:string,sku:string)=>JSON.stringify([day,project,inquiry,sku]);
/** A row is one Shanghai day, manufacturer and model. Unassigned models stay within their source order. */
export function shortageRows(checks:ShortageCheck[],threads:Record<string,SupplierThread>,workspace:WorkspaceData,today:number) {
  const entries=new Map<string,ShortageRow>(), manufacturers=new Map((workspace.manufacturers??[]).map(m=>[m.id,m]));
  const mailOwners=new Map<string,string>(), events:MailEvent[]=[];
  for(const [threadId,thread] of Object.entries(threads)){
    if(thread.manufacturer&&!manufacturers.has(thread.manufacturer.id))manufacturers.set(thread.manufacturer.id,thread.manufacturer);
    for(const line of thread.lines){
      events.push({stamp:thread.sentAt,threadId,thread,line});
      for(const reply of thread.replies){
        const answers=(businessDay(reply.receivedAt)<today?reply.closedAnswers:undefined)??reply.answers;
        const answer=answers[line.product];
        if(answer||!Object.keys(answers).length)events.push({stamp:reply.receivedAt,threadId,thread,line,reply,answer});
      }
    }
  }
  function rowFor(day:number,manufacturer:Manufacturer|undefined,order:OrderGap,tentative=false){
    const orderId=orderKey(order.project,order.inquiry);
    const key=JSON.stringify([day,manufacturer?.id??orderId,order.product]);
    let row=entries.get(key);
    if(!row){
      row={key,day,manufacturer,product:order.product,tentative,stage:"unasked",orders:new Map(),available:null,ship:"",eta:"",threadId:"",replyId:"",updated:0,unmatched:false};
      entries.set(key,row);
    }
    if(!tentative)row.tentative=false;
    const old=row.orders.get(orderId);
    if(!old||old.stamp<=order.stamp)row.orders.set(orderId,order);
    return row;
  }
  events.sort((a,b)=>a.stamp-b.stamp);
  for(const {stamp,threadId,thread,line,reply,answer} of events){
    const day=businessDay(stamp), m=thread.manufacturer;
    // Old demo records without a delivery marker retain their original historical behavior.
    if(day===today&&!thread.delivery)continue;
    mailOwners.set(orderSku(day,thread.project,thread.inquiry,line.product),m?.id??"");
    const row=rowFor(day,m,{...line,project:thread.project,inquiry:thread.inquiry,stamp:thread.sentAt});
    if(reply&&answer){
      if(answer.available!==null)row.available=answer.available;
      if(answer.ship)row.ship=answer.ship;
      if(answer.eta)row.eta=answer.eta;
      row.stage="replied";row.replyId=reply.id;row.unmatched=false;
    }else if(row.stage==="replied")continue;
    else {row.stage="waiting";if(reply){row.unmatched=true;row.replyId=reply.id;}}
    row.updated=stamp;row.threadId=threadId;
  }
  for(const check of checks){
    const day=businessDay(check.checked);
    const catalog=day===today?workspace.productManufacturers?.[check.product]:check.manufacturerId;
    const orderContact=mailOwners.get(orderSku(day,check.project,check.inquiry,check.product));
    const owner=manufacturers.get(catalog||orderContact||"");
    rowFor(day,owner,{...check,stamp:check.checked},!owner);
  }
  return [...entries.values()].sort((a,b)=>b.day-a.day||a.product.localeCompare(b.product)||a.key.localeCompare(b.key));
}

export function supplierInquiryGroups(checks:ShortageCheck[],threads:Record<string,SupplierThread>,workspace:WorkspaceData,today:number) {
  const active=checks.filter(c=>businessDay(c.checked)===today);
  type Prior = {threadId:string;product:string;manufacturer?:Manufacturer;updated:number;replied:boolean;available:number|null;eta:string;availableOn:string};
  const history=new Map<string,Prior>();
  for(const [threadId,thread] of Object.entries(threads)){
    if(!thread.delivery || !thread.sentAt)continue;
    for(const {product} of thread.lines){
      const key=JSON.stringify([thread.manufacturer?.id??orderKey(thread.project,thread.inquiry),product]);
      const record:Prior={threadId,product,manufacturer:thread.manufacturer,updated:thread.sentAt,replied:false,available:null,eta:"",availableOn:""};
      for(const reply of thread.replies){
        const answer=reply.answers[product];
        if(!answer)continue;
        record.updated=Math.max(record.updated,reply.receivedAt);
        record.replied=true;
        record.available=answer.available??record.available;
        record.eta=answer.eta||record.eta;
        record.availableOn=answer.availableOn||record.availableOn;
      }
      const old=history.get(key);
      if(!old || (record.replied&&!old.replied) || (record.replied===old.replied&&record.updated>=old.updated))history.set(key,record);
    }
  }
  const covered:Prior[]=[], unassigned:SupplierLine[]=[], pending:SupplierLine[]=[];
  const suppliers=new Map((workspace.manufacturers??[]).map(m=>[m.id,m]));
  const groups=new Map<string,SupplierLine[]>();
  for(const c of active){
    const supplier=suppliers.get(workspace.productManufacturers?.[c.product]??"");
    const prior=history.get(JSON.stringify([supplier?.id??orderKey(c.project,c.inquiry),c.product]));
    if(prior){covered.push(prior);continue;}
    const line={product:c.product,needed:c.needed,onHand:c.onHand};
    pending.push(line);
    if(!supplier){unassigned.push(line);continue;}
    const lines=groups.get(supplier.id)??[];
    lines.push(line);
    groups.set(supplier.id,lines);
  }
  return {pending,groups,unassigned,covered};
}

export function inShortagePeriod(row:ShortageRow,today:number,period:ShortagePeriod) {
  if(period==="history")return row.day<today;
  const days=period==="month"?30:period==="week"?7:1;
  return row.day<=today&&row.day>=today-(days-1)*DAY;
}
export function matchesShortageFilter(row:ShortageRow,today:number,filter:ShortageFilter) {
  return filter==="all"||(filter==="closed"?row.day<today:row.stage===filter);
}
export function shortageRoute(id:string):[ShortagePeriod,ShortageFilter] {
  const [p,f]=id.split(".");
  return [p==="week"||p==="month"||p==="history"?p:"today",f==="waiting"||f==="replied"||f==="unasked"||f==="closed"?f:"all"];
}
