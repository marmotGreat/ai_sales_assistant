import type { Product } from "./model";
import type { Locale } from "../concepts/model";
import categories from "../../../shared/product-categories.json" with { type: "json" };
import productTitles from "../../../shared/product-titles.json" with { type: "json" };

type Copy = [string, string, string, string];
const index: Record<Locale, number> = { en: 0, "zh-CN": 1, "zh-TW": 2, es: 3 };
export const categoryText: Record<string, string[]> = categories;
const uses: Record<string, Copy> = {
  bottles: ["Displays bottles for bar service.", "陈列酒瓶，方便吧台取用。", "陳列酒瓶，方便吧檯取用。", "Expone botellas para el servicio de bar."],
  glasses: ["Holds racks of glasses at the bar.", "放置杯筐，收纳玻璃杯。", "放置杯筐，收納玻璃杯。", "Aloja cestas de vasos en la barra."],
  ice: ["Holds ice for preparing drinks.", "存放调制饮品用的冰块。", "存放調製飲品用的冰塊。", "Almacena hielo para preparar bebidas."],
  drinks: ["Provides a station for preparing and serving drinks.", "用于调制和供应饮品。", "用於調製與供應飲品。", "Estación para preparar y servir bebidas."],
  prep: ["Work surface for food preparation.", "用于切配食材和备餐。", "用於切配食材與備餐。", "Superficie para preparar alimentos."],
  stand: ["Supports countertop kitchen equipment.", "用于承放台式厨房设备。", "用於承放檯式廚房設備。", "Sostiene equipos de cocina de sobremesa."],
  dishes: ["Stores dishes near the service area.", "用于收纳餐盘和餐具。", "用於收納餐盤與餐具。", "Guarda vajilla cerca del servicio."],
  wash: ["Provides a basin for washing or rinsing.", "提供清洗和冲洗用的水槽。", "提供清洗與沖洗用的水槽。", "Proporciona una cubeta para lavar o enjuagar."],
  hands: ["Handwashing at the workstation.", "供工作人员在操作区洗手。", "供工作人員在操作區洗手。", "Para el lavado de manos en el puesto de trabajo."],
  mop: ["For cleaning mops and janitorial tools.", "用于清洗拖把和保洁工具。", "用於清洗拖把與清潔工具。", "Para lavar fregonas y útiles de limpieza."],
  dishwork: ["Landing space in the dishwashing area.", "在洗碗区暂放和转送餐具。", "在洗碗區暫放與轉送餐具。", "Superficie de apoyo en la zona de lavado."],
  shelf: ["Provides storage for kitchen supplies.", "分层收纳厨房用具和物料。", "分層收納廚房用具與物料。", "Para organizar utensilios y suministros."],
  pots: ["Stores pots and pans within reach.", "用于挂放锅具。", "用於掛放鍋具。", "Para colgar ollas y sartenes."],
  faucet: ["Supplies water at a sink or cooking station.", "向指定水槽或烹饪工位供水。", "向指定水槽或烹飪工位供水。", "Suministra agua al fregadero o al puesto de cocción."],
  hot: ["Keeps prepared food warm for service.", "用于出餐前的食物保温。", "用於出餐前的食物保溫。", "Mantiene calientes los alimentos antes de servir."],
  wok: ["Cooking station for wok pans.", "供炒锅烹饪使用。", "供炒鍋烹飪使用。", "Puesto de cocción para wok."],
  carts: ["Moves supplies between kitchen stations.", "在厨房工位之间转运物料。", "在廚房工位之間轉運物料。", "Traslada suministros entre puestos de cocina."],
  bins: ["Collects waste at the workstation.", "在操作区收集废弃物。", "在操作區收集廢棄物。", "Recoge residuos en el puesto de trabajo."],
  kegs: ["Stores beverage kegs.", "用于存放啤酒桶。", "用於存放啤酒桶。", "Para almacenar barriles de bebidas."],
  pans: ["Holds baking sheets and trays.", "分层放置烤盘和托盘。", "分層放置烤盤與托盤。", "Para guardar bandejas de horno."],
  access: ["Separates adjoining service areas.", "分隔相邻作业区，供人员通行。", "分隔相鄰作業區，供人員通行。", "Separa zonas de servicio contiguas."],
  cans: ["Opens cans at a work counter.", "在操作台上开启罐头。", "在操作檯上開啟罐頭。", "Abre latas en la mesa de trabajo."],
  wrap: ["Dispenses film for wrapping food.", "供取用保鲜膜和包裹食材。", "供取用保鮮膜與包裹食材。", "Dispensa film para envolver alimentos."],
  parts: ["For installation, replacement or maintenance.", "用于对应设备的安装、更换或维护。", "用於對應設備的安裝、更換或維護。", "Para instalación, sustitución o mantenimiento."],
};

// Titles are keyed by the original price-book heading, shared by related sizes.
const titles: Record<string, string[]> = productTitles;
export function productName(p: Pick<Product, "name"|"roomMaterial">, locale: Locale) {
  if(p.roomMaterial) return [p.roomMaterial.names[index[locale]], p.roomMaterial.finishes[index[locale]]].join(" · ");
  const label = titles[p.name];
  return locale === "en" || !label ? p.name : label[index[locale] - 1];
}
export function productUse(p: Product, locale: Locale) {
  if(p.roomMaterial) return p.roomMaterial.finishes[index[locale]];
  const label = titles[p.name];
  return (label && uses[label[3]]?.[index[locale]]) || p.detail;
}
export function catalogDescription(p: Product, locale: Locale) {
  return p.roomMaterial ? productName(p, locale) : [productName(p, locale), p.detail].filter(Boolean).join(" · ");
}
export function modelOptionLabel(p: Product, locale: Locale) {
  return [p.id, categoryName(p.category, locale), catalogDescription(p, locale)].join(" · ");
}
export function categoryName(key: string, locale: Locale) {
  return categoryText[key]?.[index[locale]] ?? (key || "—");
}
export function seatingLabel(p: Product, locale: Locale) {
  if (p.seats && p.seats > 0) return [p.seats+" seats",p.seats+" 个座位",p.seats+" 個座位",p.seats+" plazas"][index[locale]];
  return (p.seats === 0 || categoryText[p.category]
    ? ["No seating","无座位","無座位","Sin plazas"]
    : ["Seats unspecified","座位数未标注","座位數未標註","Plazas sin especificar"])[index[locale]];
}
export function productKeywords(p: Product) {
  const label=titles[p.name];
  return [p.id,p.sku,p.name,p.category,p.detail,p.sku.replaceAll("-",""),p.widthIn+"x"+p.depthIn,
    ...(["en","zh-CN","zh-TW","es"] as Locale[]).map(lang=>seatingLabel(p,lang)),...(categoryText[p.category]??[]),
    ...(p.roomMaterial ? [...p.roomMaterial.names,...p.roomMaterial.finishes] : []),
    ...(label ? [...label.slice(0,3),...(uses[label[3]] ?? [])] : [])].join(" ");
}
