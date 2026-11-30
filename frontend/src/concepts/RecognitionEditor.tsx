import { useId, useState, type ReactNode } from "react";
import { ChevronRight, Crosshair } from "lucide-react";
import { usd, type Catalog } from "../lib/model";
import { useDesk } from "./context";
import { useText, type SourceLang } from "./model";
import { categoryName } from "./ordering";
import CatalogModelSelect from "../components/CatalogModelSelect";
import { catalogDescription, productName } from "../lib/productText";

type Values = {model:string;qty:string;category:string;description:string;english:string};
type Field = keyof Values;
type Scalar = string | number | null;
export type Corrections = Partial<Record<Field,{value:Scalar;before:Scalar;expected:unknown}>>;
export type EditSession = {
  item:string; tab:number; sheet:number; language:SourceLang;
  initial:Values; values:Values; previous:Partial<Record<Field,unknown>>;
};

export function correctionKeys(item:string, language:SourceLang):Record<Field,string> {
  return {model:"sku:"+item,qty:"qty:"+item,category:"category:"+item,description:`description:${language}:${item}`,
    english:"description:en:"+item};
}

function storedValue(field:Field, input:string):Scalar {
  const value=input.trim();
  if(!value)return null;
  if(field==="model")return value.toUpperCase();
  if(field==="qty")return Number(value);
  return value;
}

export function correctionsFor({values,initial,language,previous}:EditSession,catalog:Catalog,t:ReturnType<typeof useText>):Corrections {
  const changes:Corrections={};
  for(const field of Object.keys(values) as Field[]){
    if(field==="english"&&language==="en")continue;
    const value=storedValue(field,values[field]),before=storedValue(field,initial[field]);
    if(value===before)continue;
    if(field==="model"&&(typeof value!=="string"||!catalog[value])){
      throw Error(t("Choose a model from the price book.","请选择价目表中已有的型号。","請選擇價目表已有的型號。","Elige un modelo del catálogo."));
    }
    if(field==="qty"&&(typeof value!=="number"||!Number.isInteger(value)||value<1||value>999999)){
      throw Error(t("Enter a whole quantity from 1 to 999999.","数量须为 1 到 999999 的整数。","數量須為 1 到 999999 的整數。","Introduce una cantidad entera entre 1 y 999999."));
    }
    changes[field]={value,before:field==="category"&&!before?catalog[initial.model]?.category??null:before,expected:previous[field]??null};
  }
  return changes;
}

export function RecognitionEditor({session,changed,busy,saving,candidates,exactProduct,categories,sourceModel,sourceQty,onChange,onLocate,
  formId,tableId,columnCount,selection,children}:{
  session:EditSession;changed:boolean;busy:boolean;saving:boolean;candidates:string[];exactProduct:string;categories:string[];
  sourceModel:string;sourceQty:number|null;onChange:(s:EditSession)=>void;onLocate:(field:"model"|"qty"|"description")=>void;
  formId:string; tableId:string; columnCount:number; selection:ReactNode; children?:ReactNode;
}){
  const d=useDesk(),t=useText(),detailsId=useId(),[expanded,setExpanded]=useState(false);
  const {values,language}=session;
  const selected=d.catalog[values.model.trim().toUpperCase()];
  const exact=!!selected && selected.id===exactProduct;
  const first=d.catalog[candidates[0]];
  const sameFamily=first && candidates.every(id=>d.catalog[id]?.name===first.name);
  const compareWidths=sameFamily && candidates.length===2 &&
    candidates.every(id=>d.catalog[id].widthIn!=null) && first.widthIn!==d.catalog[candidates[1]].widthIn;
  const options=candidates.slice(0,2).map(id=>compareWidths ? id+" ("+d.catalog[id].widthIn+"″)" : id).join(" / ");
  const suggestion=!first
    ? t("No catalog candidate. Ask for the manufacturer's model or spec sheet.","目录中暂无合适型号，建议向客户索取厂家型号或规格表。","目錄中暫無合適型號，建議向客戶索取廠家型號或規格表。","Sin candidato. Solicita el modelo del fabricante o la ficha técnica.")
    : sameFamily
      ? productName(first,d.locale)+" · "+options+(candidates.length>2?" …":"")+" · "+
        (compareWidths?t("Which width fits?","请确认需要哪种宽度。","請確認需要哪種寬度。","¿Qué ancho necesitas?")
          :t("Confirm size and configuration.","请确认尺寸和配置。","請確認尺寸和配置。","Confirma medidas y configuración."))
      : t("Several product families fit. Confirm use and dimensions before selecting a model.","有多个可能的品类，建议先确认用途和尺寸再选型。","有多個可能的品類，建議先確認用途和尺寸再選型。","Hay varias familias posibles. Confirma el uso y las medidas.");
  const category = values.category || selected?.category;
  const count=Number(values.qty),total=selected&&Number.isSafeInteger(count)&&count>0?selected.priceCents*count:null;
  const locateModel=t("Locate original model","定位原文型号","定位原文型號","Ver modelo original");
  const locateQty=t("Locate original quantity","定位原文数量","定位原文數量","Ver cantidad original");
  const locateDescription = () => onLocate("description");
  const set=(field:Field,value:string)=>onChange({...session,values:{...values,[field]:value}});
  function selectModel(id:string) {
    const p=d.catalog[id];
    if (!p || id===values.model) return;
    const linked=id===session.initial.model ? session.initial :
      {category:p.category,description:catalogDescription(p,language),english:catalogDescription(p,"en")};
    onChange({...session,values:{...values,model:id,category:linked.category,description:linked.description,english:linked.english}});
  }
  const fieldProps = (field: Field) => ({
    "data-correct-field": field, "aria-labelledby": tableId + "-" + field, form: formId, disabled: busy,
  });
  return <>
    <tr className="rec-product-row so-result-line" data-rec-row={session.item} data-correct-form={session.item}
      data-unsaved={changed} aria-busy={saving}>
      <td>
        <div className="rec-model-choice">{selection}<div className="rec-linked-value">
          <CatalogModelSelect {...fieldProps("model")} catalog={d.catalog} candidates={candidates} value={values.model}
            locale={d.locale} onFocus={()=>onLocate("model")} onSelectModel={selectModel}/>
          <button type="button" title={locateModel + " · " + sourceModel} aria-label={locateModel}
            data-source-model={session.item} onClick={() => onLocate("model")}><Crosshair size={12}/></button>
        </div></div>
        {children && <button type="button" className="rec-disclosure" aria-expanded={expanded} aria-controls={detailsId}
          onClick={() => setExpanded(!expanded)}><ChevronRight size={12}/>{t("Quantity conflict","数量差异","數量差異","Revisar cantidad")}</button>}
      </td>
      <td><div className="rec-linked-value">
        <input {...fieldProps("qty")} type="number" min={1} max={999999} step={1} value={values.qty}
          onFocus={() => onLocate("qty")} onChange={e => set("qty", e.target.value)}/>
        <button type="button" title={locateQty + " · " + (sourceQty ?? "—")} aria-label={locateQty}
          data-source-qty={session.item} onClick={() => onLocate("qty")}><Crosshair size={12}/></button>
      </div></td>
      <td><select {...fieldProps("category")} value={values.category} onChange={e => set("category", e.target.value)}
        title={category ? categoryName(category, d.locale) : undefined}>
        <option value="">{t("Choose a category","选择类型","選擇類型","Elige una categoría")}</option>
        {categories.map(key => <option key={key} value={key}>{categoryName(key, d.locale)}</option>)}
      </select></td>
      <td><textarea {...fieldProps("description")} lang={language} rows={2} maxLength={500} value={values.description}
        onFocus={locateDescription} onClick={locateDescription} onChange={e => set("description", e.target.value)}/></td>
      {language !== "en" && <td><textarea {...fieldProps("english")} lang="en" rows={2} maxLength={500}
        value={values.english} onFocus={locateDescription} onClick={locateDescription} onChange={e => set("english", e.target.value)}/></td>}
      <td className="rec-recognition-type"><strong>{exact
        ? t("Exact match","精准匹配","精準匹配","Coincidencia exacta")
        : t("AI recommendation","AI推荐","AI推薦","Sugerencia de IA")}</strong>
        {!exact && <small>{suggestion}</small>}
      </td>
      <td className="rec-amount"><b className="so-line-total">{total === null ? "—" : usd(total)}</b>
        {total !== null && selected && <small>{count} × {usd(selected.priceCents)}</small>}
      </td>
    </tr>
    {expanded&&children&&<tr className="rec-detail-row"><td colSpan={columnCount}><div id={detailsId}>{children}</div></td></tr>}
  </>;
}
