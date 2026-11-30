import type { Product } from "./model";
import { categoryText, productName } from "./productText.ts";

type Axis = "widthIn" | "depthIn" | "heightIn";
type Limit = "target" | "exact" | "max" | "min";
type Dimension = { axis: Axis; inches: number; limit: Limit };
const locales = ["en", "zh-CN", "zh-TW", "es"] as const;

// Quotes may use either face width × depth × height or explicitly named axes in any order.
const number = String.raw`(?:\d+[- ]\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)`;
const unit = String.raw`(?:millimet(?:er|re)s?|centimet(?:er|re)s?|met(?:er|re)s?|inches|inch|in\b|feet|foot|ft\b|mm\b|cm\b|m\b|毫米|厘米|公分|公尺|米|英寸|英吋|英尺|["'])`;
const axis = String.raw`(?:\b(?:width|wide|depth|deep|height|high|tall|length|long|ancho|fondo|profundidad|alto|altura|largo)\b|(?<![a-z])[wdhl](?![a-z])|面宽|面寬|宽度?|寬度?|进深|進深|深度?|高度?|长度?|長度?)`;
const bounds = String.raw`(?:不能超过|不能超過|不超过|不超過|不大于|不大於|最多|最大|以内|以內|不小于|不小於|不少于|不少於|至少|最小|(?:必须|必須)(?:为|為|是)?|等于|等於|at most|up to|max(?:imum)?\.?|no more than|(?:must not|cannot) exceed|at least|min(?:imum)?\.?|(?:must be )?exactly|must be|como maximo|como minimo|exactamente|<=|>=|≤|≥)`;
const prefixAxis = new RegExp("(" + axis + ")\\s*(?:[:=：]|为|為|is\\b|of\\b)?\\s*(?:约|約|大约|大約|≈|about\\b|around\\b|approx(?:imately)?\\.?)?\\s*(" + bounds + ")?\\s*(" + number + ")\\s*(" + unit + ")?", "gi");
const suffixAxis = new RegExp("(" + bounds + ")?\\s*(" + number + ")\\s*(" + unit + ")?\\s*(" + axis + ")(?!\\s*[\\d:=：])", "gi");
const tuple = new RegExp("(" + number + ")\\s*(" + unit + ")?\\s*[×x*]\\s*(" + number + ")\\s*(" + unit + ")?(?:\\s*[×x*]\\s*(" + number + ")\\s*(" + unit + ")?)?", "gi");
const maxWords = /超|大于|大於|最多|最大|以[內内]|at most|up to|max|exceed|no more|<=|≤/i;
const minWords = /少|最小|小于|小於|at least|min|>=|≥/i;

function norm(text: string) {
  return text.toLowerCase().replace(/″/g,'"').replace(/(\d)([¼½¾⅛⅜⅝⅞])/g, "$1 $2").normalize("NFKC")
    .replace(/⁄/g, "/").replace(/[″“”]/g, '"').replace(/[′’]/g, "'").replace(/(\d)[-‑](?=inch|mm\b|cm\b)/g,"$1 ")
    .normalize("NFD").replace(/\p{M}/gu, "");
}

function toInches(value: string, units = "") {
  const mixed = value.match(/^(?:(\d+)[- ])?(\d+)\/(\d+)$/);
  const n = mixed ? Number(mixed[1] || 0) + Number(mixed[2]) / Number(mixed[3]) : Number(value);
  if (/^mm|^milli|毫米/.test(units)) return n / 25.4;
  if (/^cm|^centi|厘米|公分/.test(units)) return n / 2.54;
  if (/^m$|^met|公尺|^米$/.test(units)) return n / 0.0254;
  return /^(ft|feet|foot|'|英尺)$/.test(units) ? n * 12 : n;
}

function readDimensions(input: string, reference?: Product) {
  const dimensions: Dimension[] = [];
  const lengthAndWidth = /长|長|\blength\b|\blargo\b/.test(input) && !/深|\bdepth\b|\bfondo\b/.test(input);
  function add(label: string, value: string, units: string | undefined, bound: string) {
    let axis: Axis = "widthIn";
    if (/高|^(h|height|high|tall|alto|altura)$/.test(label)) axis = "heightIn";
    else if (/深|^(d|depth|deep|fondo|profundidad)$/.test(label) ||
      (lengthAndWidth && /宽|寬|^(width|wide|ancho|w)$/.test(label))) axis = "depthIn";
    const inches=toInches(value,units);
    const limit:Limit=maxWords.test(bound) ? "max" : minWords.test(bound) ? "min" : bound ? "exact" : "target";
    if (!dimensions.some(d=>d.axis===axis && d.limit===limit && Math.abs(d.inches-inches)<=0.00001))
      dimensions.push({axis,inches,limit});
  }
  // Named counts such as "36 pans" are never interpreted as exterior dimensions.
  const outerSize = input.replace(new RegExp("(?:出水管|出水口|出水嘴|出水臂|spout)\\s*(?:长度?|長度?|length)?\\s*"+number+"\\s*(?:"+unit+")?", "gi")," ");
  const precedingBound = (text:string, offset:number) => text.slice(0,offset).match(new RegExp("("+bounds+")\\s*$","i"))?.[1] || "";
  let words = outerSize.replace(tuple, (_,w,wu,d,du,h,hu,offset) => {
    const sharedUnit = hu || du || wu;
    const bound = precedingBound(outerSize,offset);
    // Price-book rows also use D × W. An explicit SKU disambiguates unlabeled pairs.
    const reversed = reference && reference.widthIn !== null && reference.depthIn !== null &&
      Math.abs(reference.widthIn-toInches(d,du||sharedUnit))<0.00001 && Math.abs(reference.depthIn-toInches(w,wu||sharedUnit))<0.00001;
    add(reversed?"d":"length", w, wu || sharedUnit, bound);
    add(reversed?"length":"d", d, du || sharedUnit, bound);
    if (h) add("h", h, hu || sharedUnit, bound);
    return " ";
  });
  words = words.replace(prefixAxis, (match,label,bound,value,units,offset,full) => {
    const preceding = precedingBound(full,offset);
    const following = full.slice(offset + match.length).match(/^\s*(以[內内]|以下|以上)/)?.[1];
    add(label,value,units,bound || preceding || (following === "以上" ? "min" : following ? "max" : ""));
    return " ";
  }).replace(suffixAxis, (_,bound,value,units,label) => {
    add(label,value,units,bound || "");
    return " ";
  });
  return {words, dimensions};
}

export function requestedSizeKey(text:string) {
  return readDimensions(norm(text)).dimensions.map(d=>d.axis+":"+d.limit+":"+Number(d.inches.toFixed(5))).sort().join("/");
}

const aliases: [RegExp, string][] = [
  [/\b(?:stands? to hold )?racks? (?:of|for) (?:clean )?(?:drinking )?glasses\b/g, "glass rack station"],
  [/酒瓶(?:展示|陈列|陳列)?架|(?:展示|陈列|陳列|摆放|擺放|放)酒瓶(?:的)?(?:架子?)?/g, "liquor display"],
  [/重型(?:不[锈鏽][钢鋼])?(?:备餐|備餐)?工作[台臺檯]|heavy[- ]duty prep tables?/g, "heavy duty work table"],
  [/工作[台臺檯桌]|操作[台臺檯]|(?:备餐|備餐)[台臺檯]|prep tables?/g, "work table"],
  [/洗手[池槽盆]|手洗[池槽]/g, "hand sink"], [/拖把[池槽]/g, "mop sink"],
  [/水[槽池]/g,"sink"], [/冰槽|冰桶/g,"ice bin"], [/壁架|墙架|牆架/g,"wall shelf"],
  [/水[龙龍][头頭]|[龙龍][头頭]/g,"faucet"], [/不[锈鏽][钢鋼]/g,"stainless steel"],
  [/带后挡板|带挡板|附後擋板/g,"backsplash"], [/重型|加厚型/g,"heavy duty"], [/经济型|經濟型/g,"economy"],
];
function plain(text: string) {
  return norm(text).replace(/\bshelves\b/g,"shelf").replace(/\b(tables|chairs|stools|barstools|sinks|faucets|racks|cabinets|stands|parts|baskets|drawers|mesas)\b/g,s=>s.slice(0,-1))
    .replace(/[^a-z0-9\p{Script=Han}]+/gu, " ").trim();
}
function wording(text: string) {
  return plain(aliases.reduce((s,[pattern,word])=>s.replace(pattern," "+word+" "),norm(text)));
}
const fillers = new Set("the and with for from please need quote commercial stainless steel ga de la el para con of in a an pcs units catalog".split(" "));
const refrigeration = /\brefrigerat(?:ed|ion|or)s?\b|\bchilled\b|\brefrigerad[oa]s?\b|冷藏/iu;
function tokens(text: string) {
  return [...new Set(text.split(/\s+/).filter(word=>word.length>1 && !fillers.has(word) && !/^\d+$/.test(word)))];
}
function includesPhrase(text: string, phrase: string) {
  return phrase.length>0 && (/\p{Script=Han}/u.test(phrase) ? text.includes(phrase) : (" "+text+" ").includes(" "+phrase+" "));
}
function dimensionDistance(product: Product, dims: Dimension[], allowNear: boolean) {
  let distance = 0;
  for (const {axis,inches,limit} of dims) {
    const value = product[axis];
    if (value == null || !Number.isFinite(inches)) return Infinity;
    const difference = value - inches;
    if (Math.abs(difference) <= 0.00001) continue;
    if (limit === "max" && difference <= 0 || limit === "min" && difference >= 0) continue;
    if (limit !== "target" || !allowNear) return Infinity;
    distance += Math.abs(difference);
  }
  return distance;
}

export function createCatalogMatcher(products: Product[]) {
  const exact = new Map<string,Product[]>();
  const refrigerated = new Set<string>();
  const groups = new Map<string,{category:string; names:string[]; terms:string[]; products:Product[]}>();
  for (const p of products) {
    if (refrigeration.test(p.name+" "+p.detail)) refrigerated.add(p.id);
    for (const key of new Set([p.id.toUpperCase(),p.sku.toUpperCase()])) {
      const same=exact.get(key);
      if (same) same.push(p); else exact.set(key,[p]);
    }
    const key = p.category + "\n" + p.name;
    let group = groups.get(key);
    if (!group) {
      const names = [...new Set(locales.map(lang=>plain(productName(p,lang))))];
      group = {category:p.category,names,terms:tokens(names.join(" ")),products:[]};
      groups.set(key,group);
    }
    group.products.push(p);
  }
  const categories = [...new Set(products.map(p=>p.category))].map(key=>({
    key, names:[key,...(categoryText[key] || [])].map(plain),
  }));
  return (label: string, description = "", family?: string): string[] => {
    const specified = exact.get(label.trim().toUpperCase());
    const input = norm(specified ? description : label + " " + description);
    const {words,dimensions} = readDimensions(input);
    const original = plain(words);
    const namedCategory = categories.find(c=>c.names.some(name=>includesPhrase(original,name)));
    const category = namedCategory?.key;
    const familyWords = namedCategory ? namedCategory.names.reduce((s,n)=>s.replace(n," "),original).trim() : original;
    const query = wording(familyWords);
    const terms = tokens(query);
    const descriptorScore = (p:Product) => {
      const detail = plain(p.name+" "+p.detail);
      return terms.filter(term=>includesPhrase(detail,term)).length;
    };
    if (specified) {
      // A printed SKU may identify two independent catalog entries.
      return specified.filter(p=>(!category || p.category===category) && dimensionDistance(p,readDimensions(input,p).dimensions,false)===0)
        .sort((a,b)=>descriptorScore(b)-descriptorScore(a)).map(p=>p.id);
    }
    const needsRefrigeration = refrigeration.test(input);
    const eligible = (p:Product) => !needsRefrigeration || refrigerated.has(p.id);
    const ranked = [...groups.values()].filter(group=>(!category || group.category===category) &&
      (!family || group.products[0].name===family) && group.products.some(eligible)).map(group=>{
      const phrase = Math.max(0,...group.names.filter(n=>includesPhrase(familyWords,n) || includesPhrase(query,n)).map(n=>n.length));
      const hits = group.terms.filter(term=>includesPhrase(query,term)).length;
      return {group,score:(phrase ? 100 + phrase : 0) + hits};
    });
    const highest = Math.max(0,...ranked.map(r=>r.score));
    if (!highest && !category && !family) return [];
    const matched = ranked.filter(r=>r.score===highest).flatMap(r=>r.group.products).filter(eligible)
      .map(p=>({id:p.id, distance:dimensionDistance(p,dimensions,true), detail:descriptorScore(p)}))
      .filter(p=>Number.isFinite(p.distance));
    const exactSize = matched.some(p=>p.distance===0);
    return matched.filter(p=>!exactSize || p.distance===0)
      .sort((a,b)=>a.distance-b.distance || b.detail-a.detail || a.id.localeCompare(b.id,"en",{numeric:true})).map(p=>p.id);
  };
}
