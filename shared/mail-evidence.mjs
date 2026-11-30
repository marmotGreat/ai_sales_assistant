export function colName(i){
  let v=i+1,s="";while(v>0){v--;s=String.fromCharCode(65+v%26)+s;v=Math.floor(v/26);}return s;
}
export function sourceMap(doc,tab,sheet,edits){
  return edits["map:"+tab+":"+sheet]||doc.sheets[sheet].mapping;
}
const skuPattern=/(?:MET|FLO|LIT)-[A-Z0-9]+(?:-[A-Z0-9]+)*(?:#\d+)?/gi;
const bulletMarker=/^\s*(?:\\?[-*–—]\s+|[•‣]\s*)/u;
const quantityAtStart=/^(\d+)(?=\s|[台臺件个個组組套座把片])\s*(?:[台臺件个個组組套座把片]\s*)?(.+)$/u;
function quantity(value){const n=Number(value.trim());return value.trim()&&Number.isSafeInteger(n)&&n>0&&n<=999999?n:null;}
function mailDescriptionAt(at,line,position,description,searchFrom) {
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
function readCount(token) {
  const digits="零一二三四五六七八九", normalized=token.replace(/[两兩]/g,"二");
  if (/^\d+$/.test(token)) return quantity(token);
  if (!/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(normalized)) return digits.indexOf(normalized)>0?digits.indexOf(normalized):null;
  const [tens,ones]=normalized.split("十");
  return (tens?digits.indexOf(tens):1)*10+(ones?digits.indexOf(ones):0);
}
export function textEvidence(doc,tab,match){
  const result=[];
  (doc.text||"").split(/\r?\n/).forEach((line,i)=>{
    const at={tab,anchor:"p"+i};
    const hits=Array.from(line.matchAll(skuPattern));
    const unmarked=line.replace(bulletMarker,"").trim();
    const listItem=hits.length===1&&bulletMarker.test(line)?unmarked.match(quantityAtStart):null;
    hits.forEach((m,j)=>{
      const start=m.index,end=start+m[0].length;
      const after=line.slice(end,hits[j+1]?.index??line.length);
      const before=line.slice(j?hits[j-1].index+hits[j-1][0].length:0,start);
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
      for(const segment of unmarked.replace(/\\$/,"").matchAll(/[^;；。]+/g)){
        const phrase=segment[0];
        const request=phrase.trim()
          .replace(/^(?:请(?:给我|报价|提供|报一下)?|請(?:給我|報價|提供)?|我们需要|我們需要|需要|采购|採購|please\s+(?:quote|price|provide)|we\s+(?:need|require)|(?:necesitamos|cotizar|solicitamos))\s*/i,"")
          .replace(/[。.!！]+$/,"").trim();
        const startsWithSize=/^\d+(?:[./-]\d+)?\s*(?:[x×*]\s*\d|英[寸吋尺]|厘米|毫米|公分|mm\b|cm\b|in\b|inch|ft\b|["″”])/i.test(request);
        const prefix=startsWithSize?null:request.match(/^(\d+)(?![\d./-])\s*(?:[x×*]|台|臺|个|個|件|pcs?\b|units?\s+of\b)?\s*(.{2,})$/i);
        const suffix=!prefix&&request.match(/^(.{2,}?)\s*[×x*]?\s*(\d+)\s*(?:台|臺|个|個|件|pcs?\.?|units?)$/i);
        const embedded=request.match(/([一二两兩三四五六七八九十\d]+)\s*(?:台|臺|个|個|件|套|组|組|架(?=[，,。]|$)|pcs\b|units\b)/i);
        const label=(prefix?.[2]||(suffix&&suffix[1])||request).trim();
        const n=prefix?.[1]||(suffix&&suffix[2])||embedded?.[1];
        const position=start+segment.index;
        const mailBoilerplate=/[?？]|以下|如下|下列|the following|siguientes?|^(?:ship(?:ping)? to|deliver(?:y)? to|la entrega|les agradecer|收货|收貨|收件|地址|subject\b|from\b|to\b)/i.test(label);
        if(label&&(n||(!mailBoilerplate&&match?.(label).length)))result.push({key:label.toUpperCase(),label,description:label,qty:n?readCount(n):null,at,qtyAt:at,
          descriptionAt:mailDescriptionAt(at,line,position,label,position),quote:line});
      }
    }
  });return result;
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
