import type { Catalog, Product } from "./model";

// Saved extractions can predate the products that now fulfil a request.
// For generic descriptions, prefer an unambiguous, relevant family in the current catalog.
export function currentCatalogFamilies(catalog:Catalog, labels:string[]) {
  const products=Object.values(catalog);
  const simpleChair=/^(?:(?:commercial|dining|restaurant|side|indoor) )*chairs?$|^(?:商用|餐厅|餐廳)?(?:餐椅|椅子?)$|^sillas?(?: comerciales?)?$/iu;
  const simpleTable=/^(?:(?:commercial|dining|restaurant) )*tables?$|^(?:商用|餐厅|餐廳)?(?:餐桌|桌子?)$|^mesas?(?: comerciales?)?$/iu;
  const coldPrep=/^refrigerated (?:pizza )?prep(?:aration)? tables?$|^冷藏(?:披萨|披薩)?备餐台$|^冷藏備餐[臺檯]$/iu;
  const hasSeating=labels.some(label=>simpleChair.test(label.trim()));
  function onlyFamily(candidates:Product[]) {
    const names=new Set(candidates.map(p=>p.name));
    return names.size===1?candidates[0].name:undefined;
  }
  return (label:string,saved:string|null|undefined)=>{
    label=label.trim();
    const diningTable=simpleTable.test(label) && (hasSeating || /dining|restaurant|餐桌/i.test(label));
    if(diningTable) {
      const dining=products.filter(p=>/dining|restaurant|farm table/i.test(p.category+" "+p.name) && /\btable\b/i.test(p.name));
      const standalone=dining.filter(p=>!(/\bset\b/i.test(p.name)));
      const family=onlyFamily(standalone.length?standalone:dining);
      if(family)return family;
    }
    if(saved && products.some(p=>p.name===saved))return saved;
    if(simpleChair.test(label))return onlyFamily(products.filter(p=>/\bchair\b/i.test(p.name) && !/\b(parts?|covers?|carts?|dollies|sets?)\b/i.test(p.name)))??saved;
    if(coldPrep.test(label))return onlyFamily(products.filter(p=>/refrigerat/i.test(p.name) && /prep(?:aration)? table/i.test(p.name)))??saved;
    return saved;
  };
}
