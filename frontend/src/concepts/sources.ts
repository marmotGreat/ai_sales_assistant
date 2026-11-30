import type { Catalog } from "../lib/model";
import { currentCatalogFamilies } from "../lib/currentCatalogFamily";
import { createCatalogMatcher, requestedSizeKey } from "../lib/catalogMatch";
import examples from "../../../shared/inquiry-emails.json";
import { documentEvidence, textEvidence, withSourceSpecs } from "../../../shared/mail-evidence.mjs";
export { colName, sourceMap } from "../../../shared/mail-evidence.mjs";
import { attachmentNames, conflict, inSource, sinkSku, sourceLines, tableSku, type DocumentSource, type Inquiry, type Mapping, type SourceFocus, type SourceLang } from "./model";

const exampleOrders:Partial<Record<string,Partial<Record<SourceLang,string[]>>>>=examples.orders;

export function fileBytes(file:File):Promise<string>{return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=()=>reject(Error(file.name));reader.readAsDataURL(file);});}

export function sources(q:Inquiry):DocumentSource[]{
  if(q.docs)return q.docs;
  const original={...q,project:q.client||q.project};
  const lang=q.lang,s=(en:string,cn:string,tw:string,es:string)=>inSource(lang,en,cn,tw,es);
  const example=exampleOrders[q.id];
  const mail:DocumentSource={kind:"text",name:"",lang,
    text:(example?.[lang]??sourceLines(original)).join("\n"),
    translation:(example?.en??sourceLines(original,"en")).join("\n")};
  const additional=example?textEvidence(mail,0).filter(e=>e.key!==tableSku):[];
  const books=attachmentNames(q).map((name,i):DocumentSource=>{
    const units=s("Units","数量","數量","Unidades"),model=s("Model","型号","型號","Modelo"),desc=s("Description","品名","品名","Descripción");
    const rows=i===0?[[original.project], [s("Equipment schedule","设备清单","設備清單","Lista de equipos")],[],[desc,model,units],[s("Heavy-duty work table","重型工作台","重型工作檯","Mesa de trabajo reforzada"),tableSku,String(conflict(q)?10:q.qty)]]:
      [[original.project],[units,desc,model],["2",s("Hand sink","洗手池","洗手槽","Lavamanos"),sinkSku]];
    if(i===0)for(const e of additional){
      const desc=e.description??(e.key===sinkSku?s("Hand sink","洗手池","洗手槽","Lavamanos"):e.label);
      rows.push([desc,e.key,e.qty===null?"":String(e.qty)]);
    }
    return {kind:"workbook",name,lang,sheets:[{name:i===0?"Equip.":"Ref.",rows,merges:[],mapping:i===0?{header:3,description:0,sku:1,qty:2}:{header:1,description:1,sku:2,qty:0}}]};
  });
  return [mail,...books];
}
export type Evidence={key:string;label:string;description?:string;specs?:string;recommendedFamily?:string|null;qty:number|null;at:SourceFocus;qtyAt:SourceFocus;descriptionAt:SourceFocus;quote:string};
export type Demand={key:string;label:string;product:string;exactProduct:string;choices:string[];qty:number|null;options:{tab:number;qty:number}[];evidence:Evidence[];manual?:boolean};
export function demands(docs:DocumentSource[],edits:Record<string,unknown>,catalog:Catalog):Demand[]{
  const match=createCatalogMatcher(Object.values(catalog));
  const fields=docs.flatMap((doc,tab)=>{
    const remapped=doc.sheets?.some((_,sheet)=>edits["map:"+tab+":"+sheet]);
    if(doc.kind==="text"){
      const fields=doc.extracted&&(!doc.text||(doc.extractionVersion??0)>=2)
        ? doc.extracted : textEvidence(doc,tab,match,doc.extracted);
      return withSourceSpecs(fields);
    }
    if(doc.extractionVersion && doc.extracted && !remapped)return doc.extracted;
    const detected=documentEvidence(doc,tab,edits,match);
    if (!doc.extracted || remapped) return detected;
    const at=(e:Evidence)=>JSON.stringify([e.at.sheet,e.at.anchor,e.label]);
    const bySource=new Map(detected.map(e=>[at(e),e]));
    const captured=doc.extracted.map(e=>{
      const fresh=bySource.get(at(e));
      bySource.delete(at(e));
      return fresh?.specs ? {...e,key:fresh.key,specs:fresh.specs} : e;
    });
    return [...captured,...bySource.values()];
  });
  const grouped=new Map<string,Evidence[]>();
  const currentFamily=currentCatalogFamilies(catalog,fields.map(e=>e.label));
  const sizesByItem=new Map<string,Map<string,string>>();
  fields.forEach(e=>{
    let key=e.key.trim().toUpperCase();
    if (catalog[key]?.sku===key && catalog[key+"#2"] && e.description) {
      const variant=match(e.label,[e.description,e.specs].filter(Boolean).join(" "))[0];
      if (variant) key=variant;
    } else if (!catalog[key] && e.specs) {
      const size=requestedSizeKey(e.specs);
      if (size) {
        const sizes=sizesByItem.get(key)??new Map<string,string>();
        sizesByItem.set(key,sizes);
        if (!sizes.has(size))sizes.set(size,sizes.size ? key+" · "+size : key);
        key=sizes.get(size)!;
      }
    }
    const group=grouped.get(key);
    if(group)group.push(e);else grouped.set(key,[e]);
  });
  const items:Demand[]=[];
  for (const [key,evidence] of grouped) {
    if(edits["row:"+key]===false)continue;
    const label=evidence[0].label;
    const hints=[...new Set(evidence.flatMap(e=>[e.description===label?undefined:e.description,e.specs]).filter(Boolean))].join(" ");
    const explicit=!!catalog[label.trim().toUpperCase()];
    const family=currentFamily(label,evidence.find(e=>e.recommendedFamily!==undefined)?.recommendedFamily);
    const choices=family===null && !explicit ? [] : match(label,hints,explicit?undefined:family??undefined);
    const selected=edits["sku:"+key];
    const first=catalog[choices[0]];
    const sameCategory=first&&choices.every(id=>catalog[id].category===first.category);
    const product=typeof selected==="string"&&catalog[selected]?selected:first&&(explicit||family||sameCategory)?first.id:"";
    const exactProduct=explicit&&choices.length===1?choices[0]:"";
    const sums=new Map<number,number|null>();
    evidence.forEach(e=>{const existing=sums.get(e.at.tab);sums.set(e.at.tab,existing===null||e.qty===null?null:(existing||0)+e.qty);});
    const options=Array.from(sums,([tab,qty])=>({tab,qty})).filter((x):x is {tab:number;qty:number}=>x.qty!==null);
    const distinct=new Set(options.map(x=>x.qty));
    const selectedQty=edits["qty:"+key];
    items.push({key,label,choices,product,exactProduct,evidence,options,qty:typeof selectedQty==="number"?selectedQty:
      distinct.size===1&&options.length===sums.size?options[0].qty:null});
  }
  for(const [field,value] of Object.entries(edits)){
    if(!field.startsWith("row:MANUAL:") || !value || typeof value!=="object" ||
      !("tab" in value && "sheet" in value && "model" in value && "qty" in value))continue;
    const {tab,sheet,model,qty}=value;
    if(typeof tab!=="number" || !docs[tab] || typeof sheet!=="number" ||
      typeof model!=="string" || typeof qty!=="number")continue;
    const key=field.slice(4), selected=edits["sku:"+key], editedQty=edits["qty:"+key];
    const product=typeof selected==="string"&&catalog[selected]?selected:model;
    const at={tab,sheet,anchor:""};
    items.push({key,label:model,product,exactProduct:product,choices:catalog[model]?[model]:[],
      qty:typeof editedQty==="number"?editedQty:qty,options:[],manual:true,
      evidence:[{key,label:model,qty,at,qtyAt:at,descriptionAt:at,quote:""}]});
  }
  return items;
}
