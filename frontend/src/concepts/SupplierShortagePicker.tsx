import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { catalogDescription } from "../lib/productText";
import { useDesk } from "./context";
import { ManufacturerAssignment } from "./ManufacturerAssignment";
import { useText, type Manufacturer, type SupplierLine } from "./model";

type Props = {supplier?:Manufacturer;lines:SupplierLine[];selected:SupplierLine[];disabled?:boolean;onChoose:(lines:SupplierLine[])=>void};

export function UnassignedShortages({lines}:{lines:SupplierLine[]}) {
  const [selected,setSelected]=useState<string[]>([]);
  return <div className="lx-supplier-mail" data-unassigned-shortages>
    <SupplierShortagePicker lines={lines} selected={lines.filter(l=>selected.includes(l.product))}
      onChoose={items=>setSelected(items.map(l=>l.product))}/>
  </div>;
}

export function SupplierShortagePicker({supplier,lines,selected,disabled=false,onChoose}:Props) {
  const d=useDesk(),t=useText();
  const [editing,setEditing]=useState<string[]>([]);
  const editingProducts=editing.filter(sku=>lines.some(l=>l.product===sku));
  const picked=new Set(selected.map(l=>l.product));
  const assign=t("Assign supplier","指定供应商","指定供應商","Asignar proveedor");
  const change=t("Change supplier","更改供应商","更改供應商","Cambiar proveedor");
  return <>
    <div className="lx-supply-pick-head"><strong>{supplier
      ? <>{supplier.name} <small>{supplier.id}</small></>
      : t("Supplier unassigned","待指定供应商","待指定供應商","Proveedor sin asignar")}</strong>
      <label><input type="checkbox" aria-label={t("Select all models in this group","全选本组型号","全選本組型號","Seleccionar todos los modelos de este grupo")}
        disabled={disabled} checked={lines.length>0&&selected.length===lines.length}
        onChange={e=>onChoose(e.target.checked?lines:[])}/>{t("Select all","全选","全選","Todos")}</label></div>
    {!supplier&&<p className="lx-supplier-receipt">{t("Assign each model to its supplier. Models assigned to the same supplier share a draft.",
      "请逐项指定供货方。同一供应商的型号会进入同一封草稿。","請逐項指定供貨方。同一供應商的型號會進入同一封草稿。",
      "Asigna cada modelo a su proveedor. Los modelos de un mismo proveedor comparten un borrador.")}</p>}
    <div className="lx-supply-table-wrap"><table className="lx-supply-table lx-shortage-picker"><thead><tr>
      <th scope="col">{t("Product / Model ID","商品 / Model ID","商品 / Model ID","Producto / Model ID")}</th>
      <th scope="col">{t("Needed","需求量","需求量","Necesario")}</th>
      <th scope="col">{t("On hand","登记在库","登記在庫","En inventario")}</th>
      <th scope="col">{t("Shortage quantity","本次缺货量","本次缺貨量","Cantidad faltante")}</th>
      <th scope="col">{t("Supplier","供应商","供應商","Proveedor")}</th>
    </tr></thead><tbody>{lines.map(l=><tr key={l.product}>
      <th scope="row"><label><input type="checkbox" data-select-shortage={l.product} checked={picked.has(l.product)} disabled={disabled}
        onChange={e=>onChoose(lines.filter(s=>s.product===l.product?e.target.checked:picked.has(s.product)))}/>
        <span>{d.catalog[l.product]?catalogDescription(d.catalog[l.product],d.locale):l.product}<small>{d.catalog[l.product]?.sku||l.product}</small></span></label></th>
      <td>{l.needed}</td><td>{l.onHand}</td><td data-shortage-qty={l.product}>{Math.max(0,l.needed-l.onHand)}</td>
      <td><button type="button" className="lx-owner-picker" data-assign-shortage={l.product} disabled={disabled}
        aria-label={(supplier?change:assign)+" · "+l.product} onClick={()=>setEditing([l.product])}>
        {supplier?.name??assign}<ChevronDown size={13} aria-hidden="true"/></button></td>
    </tr>)}</tbody></table></div>
    {!supplier&&selected.length>0&&!editingProducts.length&&<div className="lx-assign-actions">
      <button type="button" onClick={()=>setEditing(selected.map(l=>l.product))}>{t("Assign selected models to one supplier",
        "为所选型号指定同一供应商","為所選型號指定同一供應商","Asignar un proveedor a los modelos seleccionados")} ({selected.length})</button></div>}
    {editingProducts.length>0&&<div className="lx-owner-editor">
      <div className="lx-supply-toolbar"><strong>{editingProducts.join(" · ")}</strong>
        <button type="button" onClick={()=>setEditing([])}>{t("Cancel","取消","取消","Cancelar")}</button></div>
      <ManufacturerAssignment key={JSON.stringify(editingProducts)} products={editingProducts} onSaved={()=>{
        setEditing([]);
        if(!supplier)onChoose(selected.filter(l=>!editingProducts.includes(l.product)));
      }}/>
    </div>}
  </>;
}
