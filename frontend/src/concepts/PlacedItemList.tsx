import { usd, type Catalog, type Piece } from "../lib/model";
import { furnitureName, furnitureType } from "../lib/diningFurniture";
import { placedProducts, type NumberedPiece } from "../lib/placedProducts";
import { categoryName, productName } from "../lib/productText";
import { useDesk } from "./context";
import { useText } from "./model";

type Props = {
  items: Piece[];
  catalog: Catalog;
  selected: string;
  onSelect: (key:string)=>void;
  unitPrice: (id:string)=>number;
  furniturePrice: (id:string)=>number;
  openCatalog: ()=>void;
};

export function PlacedItemList({items,catalog,selected,onSelect,unitPrice,furniturePrice,openCatalog}:Props) {
  const {locale,workspace}=useDesk(), t=useText();
  const {products,furniture,unknown}=placedProducts(items,catalog);
  const numbers=(pieces:NumberedPiece[],name:string)=><div className="lx-piece-numbers">{pieces.map(piece=>
    <button key={piece.key} type="button" data-select-piece={piece.key} aria-pressed={piece.key===selected}
      onClick={()=>onSelect(piece.key)} aria-label={name+" #"+piece.number}>#{piece.number}</button>)}</div>;
  return <div className="lx-palette-list lx-placed-groups">
    {(products.size>0||!furniture.size)&&<h3>{t("Catalog equipment","已匹配商品","已匹配商品","Equipos del catálogo")}</h3>}
    {products.size===0 && !furniture.size && <div className="lx-empty-products">
      <p>{t("No catalog equipment placed.","尚未摆放目录商品。","尚未擺放目錄商品。","Todavía no hay equipos del catálogo.")}</p>
      <button type="button" onClick={openCatalog}>{t("Add equipment","添加设备","新增設備","Añadir equipos")}</button>
    </div>}
    <ul className="lx-placed-list">{Array.from(products,([id,{product,pieces}])=>{
      const name=productName(product,locale),price=unitPrice(id),qty=workspace.stock[id]?.qty;
      const dimensions=[product.widthIn,product.depthIn,product.heightIn].filter(v=>v!=null).join(" × ");
      return <li key={id} data-placed-product={id}>
        <button className="lx-placed-model" type="button" onClick={()=>onSelect(pieces[0].key)}>
          <b>{name}</b><span data-placed-qty={pieces.length}>× {pieces.length}</span></button>
        <strong className="lx-placed-sku">{product.sku}</strong>
        <small>{categoryName(product.category,locale)}{dimensions && " · "+dimensions+" in"}</small>
        {product.detail && <small>{product.detail}</small>}
        <small>{qty==null?t("Stock unconfirmed","库存待确认","庫存待確認","Existencias pendientes"):
          t("In stock","现货","現貨","En stock")+" "+qty}</small>
        <div className="lx-placed-amount"><small>{usd(price)} × {pieces.length}</small>
          <strong data-placed-total>{usd(price*pieces.length)}</strong></div>
        {numbers(pieces,name)}
      </li>;
    })}</ul>
    {unknown.size>0 && <section><h3>{t("Match a model","待匹配型号","待匹配型號","Modelos por vincular")}</h3>
      {Array.from(unknown,([id,pieces])=><div key={id}><b>{id}</b>{numbers(pieces,id)}</div>)}</section>}
    {furniture.size>0 && <details className="lx-placed-furniture" open={products.size===0}>
      <summary>{t("Placed furniture","已摆放家具","已擺放家具","Mobiliario del plano")} · {items.filter(p=>furnitureType(p.product)).length}</summary>
      <ul className="lx-placed-list">{Array.from(furniture,([id,pieces])=>{
        const f=furnitureType(id)!,name=furnitureName(f,locale);
        return <li key={id} data-placed-furniture={id}><button type="button" className="lx-placed-model" onClick={()=>onSelect(pieces[0].key)}>
          <b>{name}</b><span>× {pieces.length}</span></button>
          <div className="lx-placed-amount"><small>{usd(furniturePrice(id))} × {pieces.length}</small><strong>{usd(furniturePrice(id)*pieces.length)}</strong></div>
          {numbers(pieces,name)}</li>;
      })}</ul></details>}
  </div>;
}
