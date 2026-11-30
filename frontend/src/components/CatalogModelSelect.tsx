import { useState, type SelectHTMLAttributes } from "react";
import { useText, type Locale } from "../concepts/model";
import type { Catalog } from "../lib/model";
import { modelOptionLabel, productName } from "../lib/productText";
import styles from "./CatalogModelSelect.module.css";

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange"> & {
  catalog: Catalog; candidates: string[]; value: string; locale: Locale; onSelectModel: (id: string) => void;
};

export default function CatalogModelSelect({catalog,candidates,value,locale,onSelectModel,onFocus,className,...props}: Props) {
  const t=useText(), [loaded,setLoaded]=useState(false);
  const option=(id:string)=>{
    const product=catalog[id];
    const name=productName(product,locale);
    const shortName=name.length>40?name.slice(0,39)+"…":name;
    return <option key={id} value={id} title={modelOptionLabel(product,locale)}>{id===value?id:id+" · "+shortName}</option>;
  };
  const recommended=new Set(candidates);
  // The picker can move focus to an option while the menu is still open.
  const rest=loaded ? Object.keys(catalog).filter(id=>!recommended.has(id)) : [];
  return <select {...props} className={[styles.model,className].filter(Boolean).join(" ")} value={value} title={catalog[value]?modelOptionLabel(catalog[value],locale):undefined}
    onPointerDown={()=>setLoaded(true)} onFocus={e=>{setLoaded(true);onFocus?.(e)}}
    onChange={e=>onSelectModel(e.target.value)}>
    {!value&&<option value="" disabled>{t("Choose a model","选择型号","選擇型號","Elige un modelo")}</option>}
    {loaded ? <>
      {candidates.length>0&&<optgroup label={t("Matching models","匹配型号","符合的型號","Modelos coincidentes")}>{candidates.map(option)}</optgroup>}
      {rest.length>0&&<optgroup label={t("Other catalog models","其他目录型号","其他目錄型號","Otros modelos del catálogo")}>{rest.map(option)}</optgroup>}
    </> : value && catalog[value] ? option(value) : null}
  </select>;
}
