import { useState } from "react";
import { ListChecks } from "lucide-react";
import { productName } from "../lib/productText";
import { useDesk } from "./context";
import { ManufacturerAssignment } from "./ManufacturerAssignment";
import { useText, type SupplierLine } from "./model";

export function SupplierAssignmentTable({lines,unassigned}:{lines:SupplierLine[];unassigned:number}) {
  const d=useDesk(),t=useText();
  const [batch,setBatch]=useState(false),[picked,setPicked]=useState<string[]>([]),[saving,setSaving]=useState(false);
  const selected=lines.filter(line=>picked.includes(line.product)).map(line=>line.product);
  const all=selected.length===lines.length,partial=selected.length>0&&!all;
  const records=new Map(d.workspace.manufacturers.map(m=>[m.id,m.name]));
  const needed=t("Needed","需求量","需求量","Necesario"),stock=t("On hand","在库","在庫","En stock");
  const shortage=t("Shortage","缺货量","缺貨量","Faltante"),supplier=t("Supplier","供应商","供應商","Proveedor");
  const selectAll=t("Select all items","全选商品","全選商品","Seleccionar todos los artículos");
  function changeMode(next:boolean) {
    setBatch(next);
    setPicked([]);
  }
  return <section className="lx-assignment-panel" data-supplier-assignment data-unassigned-shortages={unassigned||undefined}>
    <header className="lx-assignment-head">
      <div><h4>{t("Shortage items","缺货商品","缺貨商品","Artículos faltantes")}</h4>
        <span aria-live="polite">{t(lines.length+" items",lines.length+" 项",lines.length+" 項",lines.length+" artículos")}
          {" · "}{unassigned?t(unassigned+" unassigned",unassigned+" 项待指定",unassigned+" 項待指定",unassigned+" sin asignar"):
            t("All assigned","已全部指定","已全部指定","Todos asignados")}</span></div>
      <button type="button" data-batch-suppliers aria-pressed={batch} disabled={saving} onClick={()=>changeMode(!batch)}>
        <ListChecks size={15} aria-hidden="true"/>{batch?t("Exit bulk edit","退出批量","退出批次","Salir de asignación múltiple"):
          t("Assign in bulk","批量指定供应商","批次指定供應商","Asignar en grupo")}</button>
    </header>
    {batch&&<div className="lx-batch-bar" data-batch-toolbar>
      <strong aria-live="polite">{t(selected.length+" selected","已选 "+selected.length+" 项","已選 "+selected.length+" 項",selected.length+" seleccionados")}</strong>
      <ManufacturerAssignment mode="batch" products={selected} locked={saving} onSaving={setSaving} onSaved={()=>changeMode(false)}
        label={t("Supplier for selected items","为选中商品指定同一供应商","為所選商品指定同一供應商","Proveedor para los artículos seleccionados")}/>
    </div>}
    <div className="lx-assignment-table-wrap"><table className="lx-supply-table lx-assignment-table">
      <thead><tr><th scope="col"><span className="lx-assignment-product">{batch&&<input type="checkbox" data-batch-all aria-label={selectAll}
        aria-checked={partial?"mixed":all} ref={el=>{if(el)el.indeterminate=partial;}} checked={all} disabled={saving}
        onChange={e=>setPicked(e.target.checked?lines.map(l=>l.product):[])}/>}
        {batch?selectAll:t("Product / specifications","商品 / 规格","商品 / 規格","Producto / especificaciones")}</span></th>
        {[needed,stock,shortage,supplier].map(title=><th scope="col" key={title}>{title}</th>)}</tr></thead>
      <tbody>{lines.map(line=>{
        const product=d.catalog[line.product],id=product?.sku||line.product;
        const name=product?productName(product,d.locale):id;
        const owner=records.get(d.workspace.productManufacturers?.[line.product]??"");
        return <tr key={line.product} data-assignment-row={line.product} data-picked={batch&&selected.includes(line.product)||undefined}>
          <th scope="row"><div className="lx-assignment-product">
            {batch&&<input type="checkbox" data-batch-product={line.product} aria-label={name+" · "+id}
              disabled={saving} checked={selected.includes(line.product)} onChange={e=>setPicked(e.target.checked?[...selected,line.product]:selected.filter(s=>s!==line.product))}/>}
            <div><strong>{name}</strong>{product?.detail&&<span>{product.detail}</span>}{product&&<small>{id}</small>}</div>
          </div></th>
          <td data-label={needed}>{line.needed}</td><td data-label={stock}>{line.onHand}</td>
          <td data-label={shortage}><b data-shortage-qty={line.product}>{line.needed-line.onHand}</b></td>
          <td data-label={supplier}>{batch?<span className={owner?"":"lx-unassigned-name"}>{owner||t("Unassigned","待指定","待指定","Sin asignar")}</span>:
            <ManufacturerAssignment mode="row" products={[line.product]} locked={saving} onSaving={setSaving}
              label={supplier+" · "+name+" · "+id}/>}</td>
        </tr>;
      })}</tbody>
    </table></div>
    <p className="lx-assignment-note">{t("Supplier changes are saved to the product catalog.","供应商选择会同步到商品档案。","供應商選擇會同步到商品檔案。","Los cambios de proveedor se guardan en el catálogo.")}</p>
  </section>;
}
