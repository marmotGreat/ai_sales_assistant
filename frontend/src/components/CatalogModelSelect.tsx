import { useState, type SelectHTMLAttributes } from "react";
import { useText, type Locale } from "../concepts/model";
import type { Catalog } from "../lib/model";
import { modelOptionLabel } from "../lib/productText";

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange"> & {
  catalog: Catalog; candidates: string[]; value: string; locale: Locale; onSelectModel: (id: string) => void;
};

export default function CatalogModelSelect({catalog,candidates,value,locale,onSelectModel,onFocus,onBlur,...props}: Props) {
  const t=useText(), [open,setOpen]=useState(false);
  const option=(id:string)=><option key={id} value={id}>{modelOptionLabel(catalog[id],locale)}</option>;
  const recommended=new Set(candidates);
  // Only the active row needs the complete catalog, even in a large imported workbook.
  const rest=open ? Object.keys(catalog).filter(id=>!recommended.has(id)) : [];
  return <select {...props} value={value} title={catalog[value]?modelOptionLabel(catalog[value],locale):undefined}
    onPointerDown={()=>setOpen(true)} onFocus={e=>{setOpen(true);onFocus?.(e)}} onBlur={e=>{setOpen(false);onBlur?.(e)}}
    onChange={e=>onSelectModel(e.target.value)}>
    {!value&&<option value="" disabled>{t("Choose a model","选择型号","選擇型號","Elige un modelo")}</option>}
    {open ? <>
      {candidates.length>0&&<optgroup label={t("Matching models","匹配型号","符合的型號","Modelos coincidentes")}>{candidates.map(option)}</optgroup>}
      {rest.length>0&&<optgroup label={t("Other catalog models","其他目录型号","其他目錄型號","Otros modelos del catálogo")}>{rest.map(option)}</optgroup>}
    </> : value && catalog[value] ? option(value) : null}
  </select>;
}
