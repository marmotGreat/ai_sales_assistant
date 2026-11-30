import { findProducts, type Catalog } from "../lib/model";
import examples from "../../../shared/inquiry-emails.json";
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
export function colName(i:number):string{
  let v=i+1,s="";while(v>0){v--;s=String.fromCharCode(65+v%26)+s;v=Math.floor(v/26);}return s;
}
export function sourceMap(doc:DocumentSource,tab:number,sheet:number,edits:Record<string,unknown>):Mapping{
  return (edits["map:"+tab+":"+sheet] as Mapping)||doc.sheets![sheet].mapping;
}
export type Evidence={key:string;label:string;description?:string;qty:number|null;at:SourceFocus;qtyAt:SourceFocus;descriptionAt:SourceFocus;quote:string};
export type Demand={key:string;label:string;product:string;choices:string[];qty:number|null;options:{tab:number;qty:number}[];evidence:Evidence[]};
const skuPattern=/(?:MET|FLO|LIT)-[A-Z0-9]+(?:-[A-Z0-9]+)*(?:#\d+)?/gi;
const bulletMarker=/^\s*(?:\\?[-*–—]\s+|[•‣]\s*)/u;
const quantityAtStart=/^(\d+)(?=\s|[台臺件个個组組套座把片])\s*(?:[台臺件个個组組套座把片]\s*)?(.+)$/u;
function quantity(value:string){const n=Number(value.trim());return value.trim()&&Number.isSafeInteger(n)&&n>0&&n<=999999?n:null;}
function mailDescriptionAt(at:SourceFocus,line:string,position:number,description:string|undefined,searchFrom:number):SourceFocus {
  const start=Math.max(line.lastIndexOf(";",position-1),line.lastIndexOf("；",position-1))+1;
  const boundary=line.slice(position).search(/[;；]/);
  const end=boundary<0?line.length:position+boundary;
  if(description){
    const offset=line.indexOf(description,Math.max(start,searchFrom));
    if(offset>=0 && offset+description.length<=end)return {...at,range:[offset,offset+description.length]};
  }
  const text=line.slice(start,end).trim(),offset=line.indexOf(text,start);
  return {...at,range:[offset,offset+text.length]};
}
function textEvidence(doc:DocumentSource,tab:number):Evidence[]{
  const result:Evidence[]=[];
  (doc.text||"").split(/\r?\n/).forEach((line,i)=>{
    const at={tab,anchor:"p"+i};
    const hits=Array.from(line.matchAll(skuPattern));
    const unmarked=line.replace(bulletMarker,"").trim();
    const listItem=hits.length===1&&bulletMarker.test(line)?unmarked.match(quantityAtStart):null;
    hits.forEach((m,j)=>{
      const start=m.index!,end=start+m[0].length;
      const after=line.slice(end,hits[j+1]?.index??line.length);
      const before=line.slice(j?hits[j-1].index!+hits[j-1][0].length:0,start);
      const n=after.match(/^\s*[,，:：;；|]?\s*(?:[x×*]|qty\.?|quantity|cantidad|数量|數量|共)?\s*[:：=]?\s*(\d+)\b/i)
        ||after.match(/(?:共|数量|數量|×|\bqty\b)\s*[:：=]?\s*(\d+)/i)
        ||before.match(/(\d+)\s*(?:(?:heavy[- ]duty|stainless steel|prep|work)\s+){0,3}(?:台|臺|个|個|件|pcs?\.?|units?|mesas?|tables?|lavamanos|hand sinks?)[^\d;；]{0,42}$/i)
        ||before.match(/(\d+)\s*[^\d,;；，]{0,24}$/i);
      const sku=m[0].toUpperCase();
      // A quantity-first list can contain dimensions and spout sizes before the model.
      const count=listItem?.[1]??n?.[1];
      const listed=listItem?.[2].replace(skuPattern,"").replace(/\(\s*\)|（\s*）/g,"").replace(/[,，;；\s\\]+$/u,"").trim();
      const modelSuffix=before.match(/(?:[,，]\s*)?(?:\bmodel(?:o)?|型[号號][为為是]?)\s*[:：]?\s*$/iu);
      const beforeModel=modelSuffix&&before.slice(0,modelSuffix.index).split(/[;；]/).at(-1)
        ?.match(/\d+\s*(?:[台臺件个個组組套座把片]\s*)?(.+)/u)?.[1].trim();
      const afterModel=after.match(/^\s*的\s*([^;；，,。]+?)\s*(?:共(?:计|計)?|数量|數量|[×*])\s*[:：]?\s*\d+/u)?.[1].trim();
      const description=listed||afterModel||beforeModel||undefined;
      const searchFrom=!listed&&afterModel?end:start-before.length;
      result.push({key:sku,label:sku,description:description||undefined,qty:count?quantity(count):null,at,qtyAt:at,
        descriptionAt:mailDescriptionAt(at,line,start,description,searchFrom),quote:line});
    });
    if(!hits.length){
      const start=line.indexOf(unmarked);
      for(const match of unmarked.replace(/\\$/,"").matchAll(/[^;；]+/g)){
        const phrase=match[0];
        const request=phrase.trim()
          .replace(/^(?:请(?:给我|报价|提供|报一下)?|請(?:給我|報價|提供)?|我们需要|我們需要|需要|采购|採購|please\s+(?:quote|price|provide)|we\s+(?:need|require)|(?:necesitamos|cotizar|solicitamos))\s*/i,"")
          .replace(/[。.!！]+$/,"").trim();
        const prefix=request.match(/^(\d+)\s*(?:[x×*]|台|臺|个|個|件|pcs?\b|units?\s+of\b)?\s*(.{2,})$/i);
        const suffix=!prefix&&request.match(/^(.{2,}?)\s*[×x*]?\s*(\d+)\s*(?:台|臺|个|個|件|pcs?\.?|units?)$/i);
        const label=(prefix?.[2]||(suffix&&suffix[1])||"").trim(),n=prefix?.[1]||(suffix&&suffix[2]);
        const position=start+match.index!;
        if(label&&n)result.push({key:label.toUpperCase(),label,description:label,qty:quantity(n),at,qtyAt:at,
          descriptionAt:mailDescriptionAt(at,line,position,label,position),quote:line});
      }
    }
  });return result;
}
export function demands(docs:DocumentSource[],edits:Record<string,unknown>,catalog:Catalog):Demand[]{
  const fields:Evidence[]=[];
  docs.forEach((doc,tab)=>{
    if(doc.kind==="text"){fields.push(...textEvidence(doc,tab));return;}
    doc.sheets?.forEach((s,index)=>{
      const m=sourceMap(doc,tab,index,edits);
      if(m.sku<0&&m.description<0)return;
      s.rows.slice(m.header+1).forEach((row,j)=>{
        const r=m.header+2+j,sku=row[m.sku]?.trim(),desc=row[m.description]?.trim(),label=sku||desc;
        if(!label||/^(total|subtotal|合计|合計|小计|小計)$/i.test(label))return;
        const at={tab,sheet:index,anchor:colName(sku?m.sku:m.description)+r};
        const descriptionAt=desc?{tab,sheet:index,anchor:colName(m.description)+r}:at;
        fields.push({key:label.toUpperCase(),label,description:desc,qty:quantity(row[m.qty]||""),at,descriptionAt,
          qtyAt:m.qty>=0?{tab,sheet:index,anchor:colName(m.qty)+r}:at,quote:row.filter(Boolean).join(" · ")});
      });
    });
  });
  const grouped=new Map<string,Evidence[]>();
  fields.forEach(e=>{const k=e.key.trim().toUpperCase(),group=grouped.get(k);if(group)group.push(e);else grouped.set(k,[e]);});
  const products=Object.values(catalog), exactMatches=new Map<string,string[]>();
  for(const p of products)for(const key of new Set([p.sku.toUpperCase(),p.id.toUpperCase()])){
    const matches=exactMatches.get(key);if(matches)matches.push(p.id);else exactMatches.set(key,[p.id]);
  }
  return Array.from(grouped,([key,evidence])=>{
    const choices=exactMatches.get(key)??findProducts(products,key).slice(0,12).map(p=>p.id);
    const selected=edits["sku:"+key];
    const product=typeof selected==="string"&&catalog[selected]?selected:choices.length===1?choices[0]:"";
    const sums=new Map<number,number|null>();
    evidence.forEach(e=>{const existing=sums.get(e.at.tab);sums.set(e.at.tab,existing===null||e.qty===null?null:(existing||0)+e.qty);});
    const options=Array.from(sums,([tab,qty])=>({tab,qty})).filter((x):x is {tab:number;qty:number}=>x.qty!==null);
    const distinct=new Set(options.map(x=>x.qty));
    const selectedQty=edits["qty:"+key];
    return {key,label:evidence[0].label,choices,product,evidence,options,qty:typeof selectedQty==="number"?selectedQty:
      distinct.size===1&&options.length===sums.size?options[0].qty:null};
  });
}
