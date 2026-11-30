export function colName(i){
  let v=i+1,s="";while(v>0){v--;s=String.fromCharCode(65+v%26)+s;v=Math.floor(v/26);}return s;
}
export function sourceMap(doc,tab,sheet,edits){
  return edits["map:"+tab+":"+sheet]||doc.sheets[sheet].mapping;
}
const skuPattern=/(?:MET|FLO|LIT)-[A-Z0-9]+(?:-[A-Z0-9]+)*(?:#\d+)?/gi;
const bulletMarker=/^\s*(?:\\?[-*–—]\s+|[•‣]\s*)/u;
const classifiers="台臺件个個组組套座把片张張只隻辆輛";
const englishOnes="one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const englishTens="twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const countWord="(?:\\d{1,3}(?:,\\d{3})+|\\d+|[一二两兩三四五六七八九十]+|(?:"+englishTens.join("|")+")(?:[- ](?:"+englishOnes.slice(0,9).join("|")+"))?|"+englishOnes.join("|")+")";
const quantityAtStart=new RegExp("^("+countWord+")(?:\\s*["+classifiers+"]\\s*|\\s*(?:[×*]|x(?=\\s))\\s*|\\s+(?:(?:pcs?\\.?|units?)(?:\\s+of)?\\s+)?)(.+)$","idu");
const quantityAtEnd=new RegExp("^(.+?)\\s*(?:[×*]|\\bx\\s+|\\bqty\\.?\\s*[:=]?)\\s*("+countWord+")$|^(.+?)\\s*("+countWord+")\\s*(?:["+classifiers+"]|pcs?\\.?|units?)$","idu");
const embeddedCount=new RegExp("([一二两兩三四五六七八九十\\d]+)\\s*(?:["+classifiers+"]|架(?=[，,。]|$)|pcs\\b|units\\b)","idu");
const requestLead=/^(?:(?:could|can|would)\s+you\s+)?(?:please\s+)?(?:quote(?:\s+(?:me|us))?(?:\s+(?:on|for))?|(?:give|send|provide)\s+(?:(?:me|us)\s+)?(?:a\s+)?(?:quote|price)s?\s+(?:on|for)|price|provide|we\s+(?:also\s+)?(?:need|require|would like)|necesitamos|cotizar|solicitamos)\b[\s:：]*|^(?:请(?:给我|报价|提供|报一下)?|請(?:給我|報價|提供)?|我们需要|我們需要|需要|采购|採購)[\s:：]*/iu;
const sizeAtStart=/^\d+(?:[./-]\d+)?\s*(?:[x×*]\s*\d|by\s+\d|英[寸吋尺]|厘米|毫米|公分|mm\b|cm\b|in\b|inches?\b|ft\b|feet\b|["″”%])/iu;
const specOrTerm=/^(?:inches?|mm|cm|wide|deep|high|ga\.?|gauge|watts?|volts?|amps?|days?|weeks?|months?|percent|discount|usd|dollars?|pcs\.?|units?)\b|^(?:天|周|週|折扣|美元)/iu;
const mailBoilerplate=/以下|如下|下列|the following|siguientes?|^(?:ship(?:ping)?|deliver(?:y)?|freight|unit prices?|discount|la entrega|les agradecer|逐[项項]|收货|收貨|收件|地址|运费|運費|subject\b|from\b|to\b)/iu;
const orderTerm=/^(?:(?:please\s+)?(?:quote\s+)?freight\b|shipping\b|delivery\b|(?:\d+(?:\.\d+)?\s*%\s*)?(?:discount|off)\b|\d+\s+(?:days?|weeks?)\s+(?:lead|delivery)|运费|運費)/iu;
const equipmentNoun=/(?:\b(?:chairs?|stools?|barstools?|booths?|dividers?|tables?|shelves|shelf|sinks?|faucets?|racks?|bins?|cabinets?|stations?|desks?|bench(?:es)?|refrigerators?|freezers?|mesas?|sillas?)|椅子?|桌子?|凳子?|水槽|水池|备餐台|備餐[臺檯]|工作[台臺檯]|货架|貨架)$/iu;
const separator=/[;；。]|[,，、]\s*(?:(?:and|y)\s+)?|\s+(?:and|y)\s+|以及|和|及|與|与/giu;

function namesEquipment(text){
  const name=text.replace(/[,，]?\s+\d+(?:[./-]\d+)?\s*(?:[x×*]\s*\d|\s+by\s+\d).*/iu,"");
  return equipmentNoun.test(name);
}
function quantity(value){
  const text=value.trim();
  const n=Number(/^\d{1,3}(?:,\d{3})+$/.test(text)?text.replaceAll(",",""):text);
  return Number.isSafeInteger(n)&&n>0&&n<=999999?n:null;
}
function readCount(token) {
  if (/^[\d,]+$/.test(token)) return quantity(token);
  if (/^[a-z]/i.test(token)) {
    const [first,last]=token.toLowerCase().split(/[- ]/);
    const tens=englishTens.indexOf(first);
    if(tens<0)return englishOnes.indexOf(first)+1||null;
    return (tens+2)*10+(last?englishOnes.indexOf(last)+1:0);
  }
  const digits="零一二三四五六七八九", normalized=token.replace(/[两兩]/g,"二");
  if (!/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(normalized)) return normalized.length===1&&digits.indexOf(normalized)>0?digits.indexOf(normalized):null;
  const [tens,ones]=normalized.split("十");
  return (tens?digits.indexOf(tens):1)*10+(ones?digits.indexOf(ones):0);
}
function leadingCount(text){
  if(sizeAtStart.test(text))return null;
  const counted=text.match(quantityAtStart);
  return counted&&!specOrTerm.test(counted[2])?counted:null;
}
function trailingCount(text){
  const match=text.match(quantityAtEnd);
  // A dimension such as "table 30 x 48" ends with a number too.
  if(match?.[1]&&/(?:^|\s)\d+(?:\.\d+)?\s*(?:["″”]|in(?:ches)?\.?)?$/iu.test(match[1])&&!/\bqty\b/i.test(text))return null;
  return match;
}
function purchaseParts(line){
  const breaks=Array.from(line.matchAll(separator)).filter(sep=>{
    const pos=sep.index;
    return !(sep[0]===","&&/\d/.test(line[pos-1]||"")&&/^\d{3}(?:\D|$)/.test(line.slice(pos+1,pos+5)));
  });
  const parts=[];
  let start=0;
  for(const [i,sep] of breaks.entries()){
    const end=sep.index+sep[0].length;
    const head=line.slice(end,breaks[i+1]?.index).trim().replace(/[.!?？]+$/u,"").trim();
    const left=line.slice(start,sep.index).trim().replace(bulletMarker,"").replace(requestLead,"");
    const separateName=namesEquipment(head)&&!/\b(?:with|for|of)\b/i.test(left)&&
      (leadingCount(left)||namesEquipment(left));
    const newModel=/^(?:MET|FLO|LIT)-[A-Z0-9-]+(?:#\d+)?\s*(?:[x×*]|qty\.?|数量|數量)\s*[:=]?\s*\d/i.test(head);
    if(!/^[;；。]/u.test(sep[0])&&!leadingCount(head)&&!newModel&&!trailingCount(head)&&!separateName&&!orderTerm.test(head))continue;
    parts.push({text:line.slice(start,sep.index),start});
    start=end;
  }
  parts.push({text:line.slice(start),start});
  return parts;
}

// Recover specifications from the same purchase clause in previously saved text extractions.
export function withSourceSpecs(fields){
  const lines=new Map();
  for(const field of fields){
    const anchor=field.at.anchor;
    if(!lines.has(anchor))lines.set(anchor,[]);
    lines.get(anchor).push(field);
  }
  return fields.map(field=>{
    if(!field.quote || !field.at.range)return field;
    const [start,end]=field.at.range;
    const part=purchaseParts(field.quote).find(p=>p.start<=start && end<=p.start+p.text.length);
    if(!part || (field.specs && part.text.includes(field.specs)))return field;
    const overlaps=lines.get(field.at.anchor).filter(e=>!e.at.range ||
      e.at.range[0]<part.start+part.text.length && e.at.range[1]>part.start);
    if(overlaps.length===1 && part.text.trim()!==field.label)return {...field,specs:part.text.trim()};
    return field.specs ? {...field,specs:undefined} : field;
  });
}

function partEvidence(part,start,line,at,match,inList){
  const unmarked=part.replace(bulletMarker,"").trim();
  const request=unmarked.replace(requestLead,"").replace(/[\\。.!！?？]+$/u,"").trim();
  if(!request||orderTerm.test(request))return [];
  const requestStart=part.indexOf(request), prefix=leadingCount(request);
  const location=(offset,length)=>({...at,range:[start+offset,start+offset+length]});
  const whole=location(part.indexOf(part.trim()),part.trim().length);
  const tokenAt=(offset,token)=>location(offset,token.length);
  const hits=Array.from(part.matchAll(skuPattern));
  if(hits.length){
    return hits.map((m,j)=>{
      const end=m.index+m[0].length, from=j?hits[j-1].index+hits[j-1][0].length:0;
      const after=part.slice(end,hits[j+1]?.index),before=part.slice(from,m.index);
      const preceding=hits.length===1&&prefix;
      let count, qtyAt=whole;
      if(preceding){
        count=prefix[1];
        qtyAt=tokenAt(requestStart,count);
      }else{
        const following=after.match(/^\s*[,，:：;；|]?\s*(?:[x×*]|qty\.?|quantity|cantidad|数量|數量|共)?\s*[:：=]?\s*(\d+)\b/id)
          ||after.match(/(?:共|数量|數量|×|\bqty\b)\s*[:：=]?\s*(\d+)/id);
        const precedingDigits=following?null:before.match(/(\d+)\s*(?:(?:heavy[- ]duty|stainless steel|prep|work)\s+){0,3}(?:台|臺|个|個|件|pcs?\.?|units?|mesas?|tables?|lavamanos|hand sinks?)[^\d;；]{0,42}$/id)
          ||before.match(/(\d+)\s*[^\d,;；，]{0,24}$/id);
        const captured=following||precedingDigits;
        if(captured){
          count=captured[1];
          qtyAt=tokenAt((following?end:from)+captured.indices[1][0],count);
        }
      }
      const modelSuffix=before.match(/(?:[,，]\s*)?(?:\bmodel(?:o)?|型[号號][为為是]?)\s*[:：]?\s*$/iu);
      const beforeModel=modelSuffix&&before.slice(0,modelSuffix.index).match(/\d+\s*(?:[台臺件个個组組套座把片]\s*)?(.+)/u)?.[1].trim();
      const afterModel=after.match(/^\s*的\s*([^;；，,。]+?)\s*(?:共(?:计|計)?|数量|數量|[×*])\s*[:：]?\s*\d+/u)?.[1].trim();
      const listed=preceding&&prefix[2].replace(skuPattern,"").replace(/\(\s*\)|（\s*）/g,"").replace(/[,，;；\s\\]+$/u,"").trim();
      const description=afterModel||beforeModel||listed||undefined;
      const offset=description?part.indexOf(description,afterModel?end:from):-1;
      const sku=m[0].toUpperCase();
      return {key:sku,label:sku,description,qty:count?readCount(count):null,at:tokenAt(m.index,m[0]),qtyAt,
        descriptionAt:offset>=0?tokenAt(offset,description):whole,quote:line};
    });
  }

  const suffix=!prefix&&trailingCount(request);
  const embedded=!prefix&&!suffix&&request.match(embeddedCount);
  const label=(prefix?.[2]||suffix?.[1]||suffix?.[3]||request).trim();
  const group=suffix?.[4]?4:suffix?2:1;
  const captured=prefix||suffix||embedded;
  const shortName=/^[\p{L}-]+(?:\s+[\p{L}-]+){0,3}$/u.test(label);
  const named=(inList||requestLead.test(unmarked)||shortName)&&namesEquipment(label);
  if(!captured&&(mailBoilerplate.test(label)||!(named||match?.(label).length)))return [];
  const descIndex=prefix?prefix.indices[2][0]:0;
  const descriptionAt=tokenAt(requestStart+request.indexOf(label,descIndex),label);
  const count=captured?.[group];
  const qtyAt=count?tokenAt(requestStart+captured.indices[group][0],count):whole;
  return [{key:label.toUpperCase(),label,description:label,qty:count?readCount(count):null,at:descriptionAt,qtyAt,descriptionAt,quote:line}];
}

// A legacy extraction may cover one physical line with a single merged label.
// Reuse independent saved fields (including model-only wording) within their original clause.
function mergeSavedPart(fresh,saved){
  if(!fresh.length)return saved;
  if(!saved.length)return fresh;
  const remaining=new Set(saved);
  const rows=fresh.map(row=>{
    const prior=saved.find(e=>remaining.has(e)&&e.key.toUpperCase()===row.key.toUpperCase());
    if(prior){
      remaining.delete(prior);
      return row.qty===null&&prior.qty!==null?prior:row;
    }
    const old=saved.find(e=>remaining.has(e)&&row.qty!==null&&e.label.toLowerCase().includes(row.label.toLowerCase()));
    if(old){remaining.delete(old);return row;}
    const modelField=saved.find(e=>remaining.has(e)&&row.label.toLowerCase().includes(e.label.toLowerCase()));
    if(modelField){
      remaining.delete(modelField);
      return modelField.qty===null&&row.qty!==null?{...modelField,qty:row.qty,qtyAt:row.qtyAt}:modelField;
    }
    return row;
  });
  return [...rows,...remaining];
}
export function textEvidence(doc,tab,match,saved){
  const byAnchor=new Map();
  for(const field of saved||[]){
    const key=field.at.anchor;
    if(!byAnchor.has(key))byAnchor.set(key,[]);
    byAnchor.get(key).push(field);
  }
  return (doc.text||"").split(/\r?\n/).flatMap((line,i)=>{
    const at={tab,anchor:"p"+i}, parts=purchaseParts(line);
    const previous=byAnchor.get(at.anchor)||[];
    const fresh=parts.map(({text,start})=>partEvidence(text,start,line,at,match,parts.length>1||bulletMarker.test(line)));
    if(!previous.length)return fresh.flat();
    if(!fresh.some(fields=>fields.length))return previous;
    if(parts.length===1){
      // Keep free-form model extraction authoritative except for a newly recognized explicit count.
      if(fresh[0].length!==1||fresh[0][0].qty===null)return previous;
      return mergeSavedPart(fresh[0],previous);
    }
    const savedParts=parts.map(()=>[]);
    for(const e of previous){
      const label=e.label.toLowerCase();
      const index=parts.findIndex(({text,start})=>e.at.range&&e.at.range[0]>=start&&e.at.range[1]<=start+text.length&&text.toLowerCase().includes(label));
      const unmatched=j=>!savedParts[j].some(field=>field.key===e.key);
      const exact=fresh.findIndex((rows,j)=>unmatched(j)&&rows.some(r=>r.key===e.key));
      const slot=index>=0?index:exact>=0?exact:parts.findIndex(({text},j)=>unmatched(j)&&text.toLowerCase().includes(label));
      if(slot>=0)savedParts[slot].push(e);
    }
    return fresh.flatMap((fields,j)=>mergeSavedPart(fields,savedParts[j]));
  });
}
export function documentEvidence(doc,tab,edits={},match){
  if(doc.kind==="text")return textEvidence(doc,tab,match);
  const fields=[];
  doc.sheets?.forEach((s,index)=>{
    const m=sourceMap(doc,tab,index,edits);
    const specColumns=(s.rows[m.header]||[]).map((heading,col)=>{
      const axis=heading.trim().match(/^(category|type|类别|類別|大类|大類|分类|分類|类型|類型|width|depth|height|length|widthIn|depthIn|heightIn|面宽|面寬|进深|進深|[长長宽寬深高]度?)(?:\s*[(（/]\s*(in|inch|mm|cm|m|ft|英寸|英吋|厘米|毫米|米)[)）]?)?$/i);
      return axis?{col,label:axis[1].replace(/In$/,""),units:axis[2]||""}:null;
    }).filter(c=>c!==null);
    if(m.sku<0&&m.description<0&&!specColumns.length)return;
    s.rows.slice(m.header+1).forEach((row,j)=>{
      const specs=specColumns.filter(c=>row[c.col]?.trim()).map(c=>c.label+" "+row[c.col].trim()+" "+c.units).join(" ").trim();
      const r=m.header+2+j,sku=row[m.sku]?.trim(),desc=row[m.description]?.trim(),label=sku||desc||specs;
      if(!label||/^(total|subtotal|合计|合計|小计|小計)$/i.test(label))return;
      const at={tab,sheet:index,anchor:colName(sku?m.sku:desc?m.description:specColumns[0].col)+r};
      const descriptionAt=desc?{tab,sheet:index,anchor:colName(m.description)+r}:at;
      const key=!sku&&desc&&specs?desc+" · "+specs:label;
      fields.push({key:key.toUpperCase(),label,description:desc,specs,qty:quantity(row[m.qty]||""),at,descriptionAt,
        qtyAt:m.qty>=0?{tab,sheet:index,anchor:colName(m.qty)+r}:at,quote:row.filter(Boolean).join(" · ")});
    });
  });
  return fields;
}
