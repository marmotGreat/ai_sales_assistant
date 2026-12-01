import { inSource, locales, type Locale, type Text } from "../concepts/model";
import { usd, type Catalog, type Product } from "./model";

// These three catalog series are material grades of the same plain work table.
const workTable = /^MET-(WT|WTH|WTE)-\d+$/;

export function catalogVariants(product: Product, catalog: Catalog): Product[] {
  const material=product.roomMaterial;
  if(material) return Object.values(catalog).filter(p=>p.roomMaterial?.family===material.family)
    .sort((a,b)=>a.roomMaterial!.position-b.roomMaterial!.position);
  const plainWorkTable = workTable.test(product.sku);
  return Object.values(catalog).filter(candidate =>
    candidate.category === product.category &&
    (candidate.name === product.name || (plainWorkTable && workTable.test(candidate.sku)))
  );
}

const materials: Record<string, Text> = {
  WTH: ["304 stainless top, 16 ga. · 430 stainless undershelf","304 不锈钢台面 16 Ga. · 430 不锈钢底板","304 不鏽鋼檯面 16 Ga. · 430 不鏽鋼底板","Tapa de acero 304, cal. 16 · estante de acero 430"],
  WT: ["430 stainless top & undershelf, 18 ga.","430 不锈钢台面与底板 18 Ga.","430 不鏽鋼檯面與底板 18 Ga.","Tapa y estante de acero 430, cal. 18"],
  WTE: ["430 stainless top, 18 ga. · galvanized undershelf","430 不锈钢台面 18 Ga. · 镀锌底板","430 不鏽鋼檯面 18 Ga. · 鍍鋅底板","Tapa de acero 430, cal. 18 · estante galvanizado"],
  sink: ["304 stainless sink top & bowl, 20 ga.","304 不锈钢池面与盆体 20 Ga.","304 不鏽鋼槽面與槽體 20 Ga.","Cubierta y cuba de acero 304, cal. 20"],
};

export function variantSpecification(product: Product, locale: Locale): string {
  if(product.roomMaterial) return product.roomMaterial.finishes[locales.indexOf(locale)];
  const grade = product.sku.match(workTable)?.[1]
    ?? (product.sku.startsWith("MET-WTHB-") ? "WTH" : product.sku === "MET-UBS-118" ? "sink" : "");
  const material = materials[grade];
  return [product.detail, material && inSource(locale, ...material)].filter(Boolean).join(" · ");
}

export function variantLabel(product: Product, locale: Locale, price:number|null=product.priceCents): string {
  return [product.sku, price===null?"—":usd(price), variantSpecification(product, locale)].filter(Boolean).join(" · ");
}
