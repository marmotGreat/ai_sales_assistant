import { Archive, ChevronDown, CookingPot, Droplets, GlassWater, Layers, Package, Plus, Search, Table2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { findProducts, usd, type Catalog, type Product } from "../lib/model";
import { categoryName, productName, productUse, seatingLabel } from "../lib/productText";
import { useDesk } from "./context";
import { useText } from "./model";

const symbols = {
  "Work Tables & Stands": Table2,
  "Sinks & Dish Tables": Droplets,
  "Underbar Equipment": GlassWater,
  "Dish & Beverage Cabinets": Archive,
  "Wall Shelves & Pot Racks": Layers,
  "Commercial Warmers & Proofers": CookingPot,
  "Supplies & Miscellaneous": Package,
};
const categoryOrder = Object.keys(symbols);

export function EquipmentLibrary({catalog,onAdd}:{catalog:Catalog;onAdd:(id:string)=>void}) {
  const {locale}=useDesk(), t=useText();
  const [query,setQuery]=useState(""), [category,setCategory]=useState("");
  const [expanded,setExpanded]=useState<string[]>([]);
  const all=useMemo(()=>Object.values(catalog).filter(p=>p.placeable),[catalog]);
  const categories=useMemo(()=>{
    const keys=new Set(all.map(p=>p.category));
    return [...categoryOrder.filter(key=>keys.delete(key)),...Array.from(keys)];
  },[all]);
  const groups=useMemo(()=>{
    const groups=new Map<string,Product[]>();
    for(const p of findProducts(all,query)){
      if(category && p.category!==category)continue;
      const group=groups.get(p.category);
      if(group)group.push(p); else groups.set(p.category,[p]);
    }
    return groups;
  },[all,query,category]);
  const count=Array.from(groups.values()).reduce((sum,group)=>sum+group.length,0);
  const searchText=t("Search by name, use or model","搜名称、用途或型号","搜尋名稱、用途或型號","Buscar por nombre, uso o modelo");
  return <div className="lx-equipment-library">
    <label className="lx-search"><Search size={15}/><input type="search" data-room-search value={query}
      aria-label={searchText} placeholder={searchText} onChange={e=>setQuery(e.target.value)}/></label>
    <div className="lx-equipment-filter"><select data-room-category aria-label={t("Category","分类","分類","Categoría")}
      value={category} onChange={e=>setCategory(e.target.value)}>
      <option value="">{t("All categories","全部分类","全部分類","Todas las categorías")}</option>
      {categories.map(key=><option key={key} value={key}>{categoryName(key,locale)}</option>)}
    </select><small aria-live="polite">{count} {t("models","款","款","modelos")}</small></div>
    <div className="lx-palette-list lx-equipment-groups">
      {categories.map(key=>{
        const group=groups.get(key);
        if(!group)return null;
        const open=Boolean(query.trim()||category||expanded.includes(key));
        const firstByName=new Map<string,Product>();
        if(!open)for(const p of group)if(!firstByName.has(p.name))firstByName.set(p.name,p);
        const shown=open?group:Array.from(firstByName.values()).slice(0,3);
        const Icon=symbols[key as keyof typeof symbols]??Package;
        return <section key={key} data-equipment-group={key}>
          <h3>{categoryName(key,locale)}</h3>
          {shown.map(p=><button className="lx-equipment-card" type="button" key={p.id} data-add-product={p.id}
            aria-label={t("Add","添加","新增","Añadir")+" "+productName(p,locale)+" · "+p.sku} onClick={()=>onAdd(p.id)}>
            <i aria-hidden="true"><Icon size={17}/></i><span className="lx-equipment-copy"><b>{productName(p,locale)}</b>
              <small>{productUse(p,locale)}</small><small>{seatingLabel(p,locale)} · {p.widthIn} × {p.depthIn} in</small>
              <span className="lx-equipment-id">Model ID · {p.sku}</span>
              <span className="lx-equipment-price"><strong>{usd(p.priceCents)}</strong><small>PDF p.{p.printedPage}</small></span>
            </span><Plus className="lx-add-mark" size={13}/></button>)}
          {!open && group.length>shown.length && <button className="lx-more-models" type="button" onClick={()=>setExpanded(prev=>[...prev,key])}>
            {t("View all","查看全部","檢視全部","Ver todos")} {group.length} {t("models","款","款","modelos")}<ChevronDown size={13}/></button>}
        </section>;
      })}
      {!count && <div className="lx-equipment-empty"><p>{t("No matching equipment.","没有找到匹配设备。","找不到相符設備。","No se encontraron equipos.")}</p>
        {(query||category)&&<button type="button" onClick={()=>{setQuery("");setCategory("")}}><X size={13}/>{t("Clear filters","清除筛选","清除篩選","Borrar filtros")}</button>}</div>}
    </div>
  </div>;
}
