import type { Product } from "./model";
import type { Locale } from "../concepts/model";

type Copy = [string, string, string, string];
const index: Record<Locale, number> = { en: 0, "zh-CN": 1, "zh-TW": 2, es: 3 };
export const categoryText: Record<string, Copy> = {
  "Underbar Equipment": ["Bar equipment", "吧台设备", "吧檯設備", "Equipos de bar"],
  "Work Tables & Stands": ["Work tables & stands","工作台与支架","工作檯與支架","Mesas y soportes de trabajo"],
  "Dish & Beverage Cabinets": ["Dish & beverage cabinets","餐具与饮料柜","餐具與飲料櫃","Armarios para vajilla y bebidas"],
  "Sinks & Dish Tables": ["Sinks & dish tables","水槽与洗碗台","水槽與洗碗檯","Fregaderos y mesas de lavado"],
  "Wall Shelves & Pot Racks": ["Wall shelves & pot racks","壁架与锅架","壁架與鍋架","Estantes y soportes para ollas"],
  "Commercial Kitchen Faucets": ["Commercial kitchen faucets","商用水龙头","商用水龍頭","Grifos de cocina industrial"],
  "Commercial Warmers & Proofers": ["Warmers & proofers","保温与醒发设备","保溫與醒發設備","Equipos de calor y fermentación"],
  "Supplies & Miscellaneous": ["Supplies & utility equipment","置物与辅助设备","置物與輔助設備","Suministros y equipos auxiliares"],
  "Parts & Accessories": ["Parts & accessories","零件与配件","零件與配件","Piezas y accesorios"],
};
const uses = {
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
} satisfies Record<string, Copy>;

// Titles are keyed by the original price-book heading, shared by related sizes.
type Title = [string, string, string, keyof typeof uses];
const titles: Record<string, Title> = {
  "Liquor Display": ["酒瓶展示架","酒瓶展示架","Expositor de botellas","bottles"],
  "Glass Rack Station": ["吧台杯筐架","吧檯杯筐架","Estación para cestas de vasos","glasses"],
  "Ice Bin": ["吧台冰槽","吧檯冰槽","Depósito de hielo","ice"],
  "Ice Bin with Cold Plate": ["带冷板冰槽","附冷板冰槽","Depósito de hielo con placa fría","ice"],
  "Ice Bin Cover": ["冰槽盖","冰槽蓋","Tapa del depósito de hielo","parts"],
  "Blender Station": ["搅拌机工作台","攪拌機工作檯","Estación para batidora","drinks"],
  "Bar Sink": ["吧台水槽","吧檯水槽","Fregadero de bar","wash"],
  "Dump Sink & Underbar Hand Sink": ["吧台倾倒池兼洗手池","吧檯傾倒槽兼洗手槽","Fregadero de vertido y lavamanos de bar","hands"],
  "Work Table with Backsplash, Heavy-duty": ["带后挡板重型工作台","附後擋板重型工作檯","Mesa reforzada con peto trasero","prep"],
  "Work Table, Heavy-duty": ["重型不锈钢工作台","重型不鏽鋼工作檯","Mesa de trabajo reforzada de acero inoxidable","prep"],
  "Work Table, 18 Ga.": ["18 Ga. 不锈钢工作台","18 Ga. 不鏽鋼工作檯","Mesa de trabajo de acero inoxidable, cal. 18","prep"],
  "Work Table, Economy": ["经济型工作台","經濟型工作檯","Mesa de trabajo económica","prep"],
  "Prep Table with Sink": ["带水槽备餐台","附水槽備餐檯","Mesa de preparación con fregadero","prep"],
  "Equipment Stand": ["厨房设备支架","廚房設備支架","Soporte para equipos de cocina","stand"],
  "Chip Warmer Cart": ["薯条保温推车","薯條保溫推車","Carro calentador de patatas fritas","hot"],
  "Rice Cooker Stand": ["电饭锅支架","電鍋支架","Soporte para arrocera","stand"],
  "Rice Warmer Cart": ["保温饭桶推车","保溫飯桶推車","Carro para mantenedor de arroz","carts"],
  "Beverage Cabinet with Urn Trough": ["带接水槽饮料柜","附接水槽飲料櫃","Mueble para bebidas con canal recogegotas","drinks"],
  "Dish Cabinet with Sliding Doors": ["推拉门餐具柜","推拉門餐具櫃","Armario de vajilla con puertas correderas","dishes"],
  "Dish Cabinet": ["餐具柜","餐具櫃","Armario para vajilla","dishes"],
  "Wall-mounted Hand Sink": ["壁挂式洗手池","壁掛式洗手槽","Lavamanos de pared","hands"],
  "Wall-mounted Mop Sink": ["壁挂式拖把池","壁掛式拖把槽","Fregadero mural para fregonas","mop"],
  "1-Compartment Prep Sink": ["单槽备餐水池","單槽備餐水槽","Fregadero de preparación de una cubeta","wash"],
  "2-Compartment Prep Sink": ["双槽备餐水池","雙槽備餐水槽","Fregadero de preparación de dos cubetas","wash"],
  "3-Compartment Wash Sink": ["三槽清洗水池","三槽清洗水槽","Fregadero de lavado de tres cubetas","wash"],
  "Soiled Dish Table Extension": ["待洗餐具接驳台","待洗餐具接駁檯","Mesa de entrada para vajilla sucia","dishwork"],
  "Clean Dish Table Extension": ["洁净餐具接驳台","潔淨餐具接駁檯","Mesa de salida para vajilla limpia","dishwork"],
  "Tubular Drainage Shelf": ["管式沥水架","管式瀝水架","Estante escurridor tubular","dishwork"],
  "Microwave Oven Shelf": ["微波炉托架","微波爐托架","Estante para microondas","stand"],
  "Wall Shelf": ["壁挂置物架","壁掛置物架","Estante de pared","shelf"],
  "Wall Shelf with Pot Rack": ["带锅架的壁架","附鍋架的壁架","Estante mural con soporte para ollas","pots"],
  "Slanted Rack Wall Shelf": ["倾斜式壁架","傾斜式壁架","Estante mural inclinado","shelf"],
  "Ceiling Mount Pot Rack": ["吊顶式锅架","吊頂式鍋架","Soporte de techo para ollas","pots"],
  "Wall-mounted Pot Rack": ["壁挂式锅架","壁掛式鍋架","Soporte mural para ollas","pots"],
  "Pre-rinse Faucet Sets, Heavy-duty": ["重型预冲洗龙头套装","重型預沖洗龍頭組","Conjunto reforzado de prelavado","faucet"],
  "Pre-rinse Accessories and Parts": ["预冲洗龙头配件","預沖洗龍頭配件","Accesorios para grifos de prelavado","parts"],
  "Wall-mounted Faucet, Heavy-duty": ["重型壁挂水龙头","重型壁掛水龍頭","Grifo mural reforzado","faucet"],
  "Wall-mounted Faucet, Commercial-duty": ["商用壁挂水龙头","商用壁掛水龍頭","Grifo mural comercial","faucet"],
  "4” Wall-mounted Faucet for Bar Sink": ["4 英寸壁挂吧台龙头","4 英寸壁掛吧檯龍頭","Grifo mural de bar de 4 pulgadas","faucet"],
  "4” Deck Faucet for Bar Sink": ["4 英寸台装吧台龙头","4 英寸檯裝吧檯龍頭","Grifo de encimera de bar de 4 pulgadas","faucet"],
  "4” Goose-Neck Wall-mounted Faucet for Hand / Bar Sink": ["4 英寸壁挂鹅颈龙头","4 英寸壁掛鵝頸龍頭","Grifo mural de cuello de cisne de 4 pulgadas","faucet"],
  "4” Goose Neck Deck Mount Faucet for Bar Sink": ["4 英寸台装鹅颈吧台龙头","4 英寸檯裝鵝頸吧檯龍頭","Grifo de encimera de cuello de cisne de 4 pulgadas","faucet"],
  "Automatic Wok Range Faucet": ["自动炒炉龙头","自動炒爐龍頭","Grifo automático para wok","faucet"],
  "Wok Range Faucet": ["炒炉龙头","炒爐龍頭","Grifo para cocina wok","faucet"],
  "Mop Sink Faucet with Support Bracket": ["带支架拖把池龙头","附支架拖把槽龍頭","Grifo con soporte para fregadero de limpieza","faucet"],
  "Strip Warmer": ["条形保温器","條形保溫器","Calentador de banda","hot"],
  "Cook & Hold Warmer, Counter-top": ["台式烹调保温炉","檯式烹調保溫爐","Horno de sobremesa de cocción y mantenimiento","hot"],
  "Chip Warmer": ["薯条保温器","薯條保溫器","Calentador de patatas fritas","hot"],
  "Wok Range": ["商用炒炉","商用炒爐","Cocina para wok","wok"],
  "Warming Drawers": ["抽屉式保温柜","抽屜式保溫櫃","Cajón calentador","hot"],
  "Heated Holding & Proofing Cabinets": ["保温醒发柜","保溫發酵櫃","Armario de mantenimiento y fermentación","hot"],
  "Stainless Steel Trash Receptacle": ["不锈钢垃圾桶","不鏽鋼垃圾桶","Papelera de acero inoxidable","bins"],
  "Epoxy-coated Wire Shelving": ["环氧涂层网格货架","環氧塗層網格貨架","Estantería de rejilla con recubrimiento epoxi","shelf"],
  "Keg Rack": ["啤酒桶架","啤酒桶架","Estante para barriles","kegs"],
  "Utility Carts": ["多用途推车","多用途推車","Carro de servicio","carts"],
  "Bun Pan Rack": ["烤盘架","烤盤架","Carro para bandejas de horno","pans"],
  "Swinging Traffic Door, Pro": ["双向通行门","雙向通行門","Puerta de vaivén profesional","access"],
  "Counter-mounted Can Opener": ["台装开罐器","檯裝開罐器","Abrelatas de sobremesa","cans"],
  "Film Wrapping Dispenser": ["保鲜膜分配器","保鮮膜分配器","Dispensador de film alimentario","wrap"],
  "Stainless Steel Work Table Undershelf": ["不锈钢工作台底层板","不鏽鋼工作檯底層板","Estante inferior de acero inoxidable","parts"],
  "Stainless Steel Double Overshelf": ["不锈钢双层上架","不鏽鋼雙層上架","Estante superior doble de acero inoxidable","parts"],
  "Caster Sets for Work Tables & Equipment Stands": ["工作台与支架脚轮组","工作檯與支架腳輪組","Juego de ruedas para mesas y soportes","parts"],
  "Epoxy-coated Shelving Parts": ["环氧涂层货架配件","環氧塗層貨架配件","Accesorios para estanterías epoxi","parts"],
  "S/S Baskets / Splash Guards": ["不锈钢篮筐与防溅板","不鏽鋼籃筐與防濺板","Cestas y protectores antisalpicaduras de acero inoxidable","parts"],
  "Work Table Drawer": ["工作台抽屉","工作檯抽屜","Cajón para mesa de trabajo","parts"],
  "Fryer Accessories": ["炸炉配件","炸爐配件","Accesorios para freidora","parts"],
  "Hood Filters": ["烟罩过滤器","煙罩濾網","Filtros de campana extractora","parts"],
  "Operation Valve - Knee Action": ["膝控阀","膝控閥","Válvula de accionamiento con rodilla","parts"],
  "Operation Valve - Foot Action": ["脚踏阀","腳踏閥","Válvula de pedal","parts"],
  "Waste Water Valve - Lever Handle Style": ["扳杆式排水阀","扳桿式排水閥","Válvula de desagüe con palanca","parts"],
  "Waste Water Valve - Twist Handle Style": ["旋柄式排水阀","旋柄式排水閥","Válvula de desagüe con mando giratorio","parts"],
  "Wall-mounted Faucet Parts": ["壁挂龙头配件","壁掛龍頭配件","Piezas para grifo mural","parts"],
  "4” Mount Faucet Parts": ["4 英寸龙头配件","4 英寸龍頭配件","Piezas para grifo de 4 pulgadas","parts"],
  "Wok Faucet Parts": ["炒炉龙头配件","炒爐龍頭配件","Piezas para grifo de wok","parts"],
  "Pre-rinse Wall-mounted Base": ["壁挂预冲洗底座","壁掛預沖洗底座","Base mural de prelavado","parts"],
  "Operation Valve Parts": ["操作阀配件","操作閥配件","Piezas para válvula de accionamiento","parts"],
  "Handle Waste Valve With Strainer Parts": ["带滤网排水阀配件","附濾網排水閥配件","Piezas para desagüe con colador","parts"],
  "Strip Heater Stands": ["条形保温器支架","條形保溫器支架","Soportes para calentadores de banda","parts"],
  "Can Opener Parts": ["开罐器配件","開罐器配件","Piezas para abrelatas","parts"],
};
export function productName(p: Product, locale: Locale) {
  const label = titles[p.name];
  return locale === "en" || !label ? p.name : label[index[locale] - 1];
}
export function productUse(p: Product, locale: Locale) {
  const label = titles[p.name];
  return label ? uses[label[3]][index[locale]] : p.detail;
}
export function catalogDescription(p: Product, locale: Locale) {
  return [productName(p, locale), p.detail].filter(Boolean).join(" · ");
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
    ...(label ? [...label.slice(0,3),...uses[label[3]]] : [])].join(" ");
}
