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
    {!!records.length&&<label><span>{t("Manufacturer","厂家","廠家","Fabricante")}</span><select data-manufacturer-picker required disabled={busy} value={choice} onChange={e=>setChoice(e.target.value)}>
      <option value="">{t("Select a registered manufacturer","选择已登记的厂家","選擇已登記的廠家","Elige un fabricante registrado")}</option>
      {records.map(r=><option key={r.id} value={r.id}>{r.name} · {r.id}</option>)}
      <option value="new">{t("+ New manufacturer","＋ 新建厂家","＋ 新增廠家","＋ Nuevo fabricante")}</option></select></label>}
    {choice==="new"&&<label><span>{t("Manufacturer name","厂家名称","廠家名稱","Nombre del fabricante")}</span>
      <input data-manufacturer-name required maxLength={100} disabled={busy} value={name} onChange={e=>setName(e.target.value)} placeholder={t("Registered company name","填写厂家全称","填寫廠家全名","Nombre de la empresa")}/></label>}
    {existing&&<button type="button" onClick={()=>setChoice(existing.id)}>{t("Choose existing record","选择已登记厂家","選擇已登記廠家","Seleccionar registro existente")} · {existing.name} · {existing.id}</button>}
    {error&&<p role="alert" className="lx-form-error">{error}</p>}
    <div className="lx-supplier-actions"><button type="submit" data-save-manufacturer disabled={busy||!!existing||!products.length||!choice||(choice==="new"&&!name.trim())}>
      {t("Link "+products.length+" models","确认关联 "+products.length+" 个型号","確認關聯 "+products.length+" 個型號","Asociar "+products.length+" modelos")}</button></div>
  </form>;
}

export function CatalogManufacturer({product}:{product:string}) {
  const d=useDesk(),t=useText(),[editing,setEditing]=useState(false);
  const record=d.workspace.manufacturers?.find(m=>m.id===d.workspace.productManufacturers?.[product]);
  return <section className="lx-catalog-manufacturer" data-product-manufacturer={product}>
    <div className="lx-supply-toolbar"><b>{t("Manufacturer","所属厂家","所屬廠家","Fabricante")}</b><button type="button" data-edit-manufacturer onClick={()=>setEditing(!editing)}>
      {editing?t("Cancel","取消","取消","Cancelar"):record?t("Change","更改","更改","Cambiar"):t("Link manufacturer","关联厂家","關聯廠家","Asociar fabricante")}</button></div>
    <p>{record?record.name+" · "+record.id:t("Awaiting assignment","待关联厂家","待關聯廠家","Por asignar")}</p>
    {editing&&<ManufacturerAssignment products={[product]} onSaved={()=>setEditing(false)}/>}
  </section>;
}
