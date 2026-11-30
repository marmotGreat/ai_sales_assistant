import { useState } from "react";
import { useDesk } from "./context";
import { useText, type Manufacturer } from "./model";

export function ManufacturerAssignment({products,onSaved}:{products:string[];onSaved:()=>void}) {
  const d=useDesk(),t=useText(),records=d.workspace.manufacturers??[];
  const [choice,setChoice]=useState(records.length?"":"new"),[name,setName]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const normalized=(value:string)=>value.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
  const existing=choice==="new"&&name.trim()?records.find(r=>normalized(r.name)===normalized(name)):undefined;
  async function assign() {
    if(busy||existing||!products.length||!choice||(choice==="new"&&!name.trim()))return;
    setBusy(true);setError("");
    try {
      const expected=Object.fromEntries(products.map(sku=>[sku,d.workspace.productManufacturers?.[sku]??""]));
      await d.api<Manufacturer>("assign-manufacturer",{products:expected,...(choice==="new"?{name:name.trim()}:{id:choice})});
      await d.refresh();onSaved();
    } catch(e){setError((e as Error).message);await d.refresh().catch(()=>{});}
    finally{setBusy(false);}
  }
  return <form className="lx-manufacturer-form" onSubmit={e=>{e.preventDefault();void assign();}}>
    {!!records.length&&<label><span>{t("Supplier","供应商","供應商","Proveedor")}</span><select data-manufacturer-picker required disabled={busy} value={choice} onChange={e=>setChoice(e.target.value)}>
      <option value="">{t("Choose a registered supplier","选择已登记的供应商","選擇已登記的供應商","Elige un proveedor registrado")}</option>
      {records.map(r=><option key={r.id} value={r.id}>{r.name} · {r.id}</option>)}
      <option value="new">{t("+ New supplier","＋ 新建供应商","＋ 新增供應商","＋ Nuevo proveedor")}</option></select></label>}
    {choice==="new"&&<label><span>{t("Supplier name","供应商名称","供應商名稱","Nombre del proveedor")}</span>
      <input data-manufacturer-name required maxLength={100} disabled={busy} value={name} onChange={e=>setName(e.target.value)} placeholder={t("Registered company name","填写供应商全称","填寫供應商全名","Nombre de la empresa")}/></label>}
    {existing&&<button type="button" onClick={()=>setChoice(existing.id)}>{t("Choose existing record","选择已登记的供应商","選擇已登記的供應商","Seleccionar registro existente")} · {existing.name} · {existing.id}</button>}
    {error&&<p role="alert" className="lx-form-error">{error}</p>}
    <div className="lx-supplier-actions"><button type="submit" data-save-manufacturer disabled={busy||!!existing||!products.length||!choice||(choice==="new"&&!name.trim())}>
      {t("Link "+products.length+" models","确认关联 "+products.length+" 个型号","確認關聯 "+products.length+" 個型號","Asociar "+products.length+" modelos")}</button></div>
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
