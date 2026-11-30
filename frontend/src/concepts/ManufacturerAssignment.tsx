import { useState } from "react";
import { useDesk } from "./context";
import { useText, type Manufacturer } from "./model";

type AssignmentProps = {
  products:string[];onSaved?:()=>void;mode?:"catalog"|"row"|"batch";label?:string;
  locked?:boolean;onSaving?:(busy:boolean)=>void;
};

export function ManufacturerAssignment({products,onSaved,mode="catalog",label,locked=false,onSaving}:AssignmentProps) {
  const d=useDesk(),t=useText(),records=d.workspace.manufacturers??[];
  const [choice,setChoice]=useState(mode==="catalog"&&!records.length?"new":""),[name,setName]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const normalized=(value:string)=>value.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
  const existing=choice==="new"&&name.trim()?records.find(r=>normalized(r.name)===normalized(name)):undefined;
  const isRow=mode==="row",current=isRow?d.workspace.productManufacturers?.[products[0]]??"":"";
  const disabled=busy||locked||!products.length;
  const selectValue=isRow&&choice!=="new"?current:choice;
  async function assign(target:string) {
    if(disabled||!target||(target==="new"&&!name.trim()))return;
    setBusy(true);onSaving?.(true);setError("");
    try {
      const expected=Object.fromEntries(products.map(sku=>[sku,d.workspace.productManufacturers?.[sku]??""]));
      const supplier=target!=="new"?{id:target}:existing?{id:existing.id}:{name:name.trim()};
      await d.api<Manufacturer>("assign-manufacturer",{products:expected,...supplier});
      await d.refresh();setChoice("");setName("");onSaved?.();
    } catch(e){setError((e as Error).message);await d.refresh().catch(()=>{});}
    finally{setBusy(false);onSaving?.(false);}
  }
  function select(value:string) {
    setChoice(value);setError("");setName("");
    if(isRow&&value&&value!=="new")void assign(value);
  }
  const supplierLabel=t("Supplier","供应商","供應商","Proveedor");
  return <form className={"lx-manufacturer-form lx-owner-"+mode} aria-busy={busy} onSubmit={e=>{e.preventDefault();void assign(choice);}}>
    {(mode!=="catalog"||!!records.length)&&<label>{mode==="catalog"&&<span>{supplierLabel}</span>}
      <select data-manufacturer-picker data-assign-shortage={isRow?products[0]:undefined} aria-label={label||supplierLabel}
        required disabled={disabled} value={selectValue} onChange={e=>select(e.target.value)}>
      <option value="" disabled>{t("Choose supplier","选择供应商","選擇供應商","Elegir proveedor")}</option>
      {records.map(r=><option key={r.id} value={r.id}>{r.name}{mode==="catalog"&&" · "+r.id}</option>)}
      <option value="new">{t("+ New supplier","＋ 新建供应商","＋ 新增供應商","＋ Nuevo proveedor")}</option></select></label>}
    {choice==="new"&&<label>{mode==="catalog"&&<span>{t("Supplier name","供应商名称","供應商名稱","Nombre del proveedor")}</span>}
      <input data-manufacturer-name aria-label={t("Supplier name","供应商名称","供應商名稱","Nombre del proveedor")} required maxLength={100} disabled={disabled} value={name} onChange={e=>setName(e.target.value)} placeholder={t("Supplier name","输入供应商名称","輸入供應商名稱","Nombre del proveedor")}/></label>}
    {error&&<p role="alert" className="lx-form-error">{error}</p>}
    {(!isRow||choice==="new")&&<div className="lx-supplier-actions">
      {isRow&&<button type="button" disabled={disabled} onClick={()=>{setChoice("");setName("");setError("");}}>{t("Cancel","取消","取消","Cancelar")}</button>}
      <button type="submit" data-save-manufacturer disabled={disabled||!choice||(choice==="new"&&!name.trim())}>
        {isRow?t("Save","保存","儲存","Guardar"):mode==="batch"?t("Apply to "+products.length+" items","应用到所选 "+products.length+" 项","套用到所選 "+products.length+" 項","Aplicar a "+products.length+" artículos")
          :t("Link "+products.length+" models","确认关联 "+products.length+" 个型号","確認關聯 "+products.length+" 個型號","Asociar "+products.length+" modelos")}</button></div>}
  </form>;
}

export function CatalogManufacturer({product}:{product:string}) {
  const d=useDesk(),t=useText(),[editing,setEditing]=useState(false);
  const record=d.workspace.manufacturers?.find(m=>m.id===d.workspace.productManufacturers?.[product]);
  return <section className="lx-catalog-manufacturer" data-product-manufacturer={product}>
    <div className="lx-supply-toolbar"><b>{t("Supplier","供应商","供應商","Proveedor")}</b><button type="button" data-edit-manufacturer onClick={()=>setEditing(!editing)}>
      {editing?t("Cancel","取消","取消","Cancelar"):record?t("Change","更改","更改","Cambiar"):t("Assign supplier","指定供应商","指定供應商","Asignar proveedor")}</button></div>
    <p>{record?record.name+" · "+record.id:t("Awaiting assignment","待指定供应商","待指定供應商","Por asignar")}</p>
    {editing&&<ManufacturerAssignment products={[product]} onSaved={()=>setEditing(false)}/>}
  </section>;
}
