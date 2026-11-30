import type { Product } from "../lib/model";
import { productName } from "../lib/productText";
import { catalogVariants, variantLabel, variantSpecification } from "../lib/productVariants";
import { useDesk } from "./context";
import { useText } from "./model";

export function MaterialChoice({product, lineKey, onChange, onCanvas=false}: {
  product:Product; lineKey:string; onChange:(id:string)=>void; onCanvas?:boolean;
}) {
  const {catalog,locale}=useDesk(), t=useText();
  const family=catalogVariants(product,catalog);
  const variants=onCanvas?family.filter(p=>p.placeable):family;
  const specLabel=t("Model and specifications","型号与规格","型號與規格","Modelo y especificaciones");
  if (!onCanvas && variants.length<=1) return <p>{variantSpecification(product,locale)}</p>;

  const options=variants.map(p=><option key={p.id} value={p.id}>{variantLabel(p,locale)}</option>);
  // The canvas also supports replacing a placed piece with a different equipment family.
  const replacements=onCanvas?Object.values(catalog).filter(p=>p.placeable && !family.includes(p)):[];
  return <label className={onCanvas?"lx-replace-model":undefined}>{specLabel}
    <select data-material={lineKey} data-room-replace={onCanvas||undefined} aria-label={specLabel+" · "+product.sku}
      value={product.id} onChange={e=>onChange(e.currentTarget.value)}>
      {replacements.length ? <>
        <optgroup label={t("Same series","同系列型号","同系列型號","Modelos de la serie")}>{options}</optgroup>
        <optgroup label={t("Other equipment","其他设备","其他設備","Otros equipos")}>
          {replacements.map(p=><option key={p.id} value={p.id}>{p.sku} · {productName(p,locale)}</option>)}
        </optgroup>
      </> : options}
    </select>
  </label>;
}
