import { inSource, locales, type Locale, type SupplierAnswer, type SupplierLine, type SupplierMail, type SupplierReply, type SupplierThread, type UserData } from "./model";
import type { Catalog } from "../lib/model";
import { catalogDescription, productName } from "../lib/productText";
import subjectCopy from "../../../shared/supplier-subject.json" with { type: "json" };
import { businessDay } from "./shortages";

export const lineKey = (line: SupplierLine) => JSON.stringify([line.product, line.needed, line.onHand]);
export const dailyDraftKey = (day:number,key:string) => JSON.stringify([day,key]);

export function restoreSupplierDeliveries(data:UserData, receipts:Record<string,SupplierThread> = {}, catalog:Catalog={}):UserData {
  const updates:Record<string,SupplierThread>={};
  for(const [id,receipt] of Object.entries(receipts)){
    const saved=data.supplierThreads?.[id];
    let next=saved??{...receipt,replies:[]};
    for(const incoming of receipt.replies){
      const savedReply=next.replies.find(r=>r.id===incoming.id);
      if(incoming.answerEngine==="deepseek"){
        if(!savedReply)next=appendSupplierReply(next,incoming);
        else if(savedReply.answerEngine!==incoming.answerEngine){
          const reviewed=Object.entries(savedReply.answers).filter(([,answer])=>answer.reviewed);
          const updated={...savedReply,answerEngine:incoming.answerEngine,answers:{...incoming.answers,...Object.fromEntries(reviewed)}};
          next={...next,replies:next.replies.map(r=>r===savedReply?updated:r)};
        }
        continue;
      }
      if(savedReply){
        const parsed=extractSupplierAnswers(incoming.body,receipt.lines,catalog);
        let answers=savedReply.answers;
        for(const [product,fields] of Object.entries(parsed)){
          const old=answers[product];
          if(old?.reviewed)continue;
          if(!old || (old.available===null && fields.available!==null) || (!old.availableOn && fields.availableOn) || (!old.ship && fields.ship) || (!old.eta && fields.eta)){
            answers={...answers,[product]:{...fields,availableOn:old?.availableOn||fields.availableOn,available:old?.available??fields.available,ship:old?.ship||fields.ship,eta:old?.eta||fields.eta}};
          }
        }
        if(answers!==savedReply.answers)next={...next,replies:next.replies.map(r=>r===savedReply?{...r,answers}:r)};
        continue;
      }
      next=appendSupplierReply(next,{...incoming,answers:Object.keys(incoming.answers).length?incoming.answers:extractSupplierAnswers(incoming.body,receipt.lines,catalog)});
    }
    if(next!==saved)updates[id]=next;
  }
  return Object.keys(updates).length?{...data,supplierThreads:{...data.supplierThreads,...updates}}:data;
}

export function mailKey(project: string, inquiry: string, lines: SupplierLine[], manufacturerId?:string):string {
  if(manufacturerId)return JSON.stringify([manufacturerId,mailKey(project,inquiry,lines)]);
  if (lines.length === 1) {
    const [line] = lines;
    return JSON.stringify([project, inquiry, line.product, line.needed, line.onHand]);
  }
  return JSON.stringify([project, inquiry, lines.map(lineKey).sort()]);
}

export function migrateSupplierMail(data: UserData): UserData {
  const threads = { ...data.supplierThreads }, drafts = { ...data.supplierMail };
  let changed = false;
  for (const [key, mail] of Object.entries(drafts)) {
    let parts: unknown;
    try { parts = JSON.parse(key); } catch { continue; }
    if (!mail.sentAt) {
      if(Array.isArray(parts)&&typeof parts[0]==="string"){
        drafts[dailyDraftKey(businessDay(Date.now()),key)]??=mail;
        delete drafts[key];changed=true;
      }
      continue;
    }
    if (!Array.isArray(parts) || parts.length !== 5) continue;
    const [project, inquiry, product, needed, onHand] = parts;
    if (typeof project !== "string" || typeof inquiry !== "string" || typeof product !== "string" ||
        !Number.isSafeInteger(needed) || !Number.isSafeInteger(onHand)) continue;
    threads[key] ??= { ...mail, sentAt: mail.sentAt, project, inquiry, lines: [{ product, needed, onHand }], replies: [] };
    delete drafts[key];
    changed = true;
  }
  return changed ? { ...data, supplierThreads: threads, supplierMail: drafts } : data;
}

const legacyTitle = (locale: Locale) => inSource(locale, "Availability request", "厂家询货", "廠家詢貨", "Consulta de disponibilidad");

export function supplierItems(lines: SupplierLine[], locale: Locale, catalog: Catalog): string[] {
  return lines.map((line, index) => {
    const product = catalog[line.product];
    const description = product && (catalogDescription(product, locale) || product.category)?.trim();
    const label = description || inSource(locale, "Item ", "商品 ", "商品 ", "Artículo ") + (index + 1);
    return label.replace(/\s+/g, " ") + " × " + (line.needed - line.onHand);
  });
}

// Reconstruct the previous default exactly so only untouched draft subjects are upgraded.
function legacyDetailedSubject(items: string[], locale: Locale) {
  const prefix = legacyTitle(locale) + " · ";
  const full = prefix + items.join(" / ");
  if (full.length <= 200) return full;
  let head = prefix, result = prefix;
  for (const [index, item] of items.entries()) {
    const remaining = items.length - index - 1;
    const suffix = remaining ? inSource(locale, " (+" + remaining + " more)", "（另 " + remaining + " 款）", "（另 " + remaining + " 款）", " (+" + remaining + " más)") : "";
    const candidate = head + (index ? " / " : "") + item;
    if (candidate.length + suffix.length > 200) {
      return index ? result : candidate.slice(0, 199 - suffix.length).trimEnd() + "…" + suffix;
    }
    head = candidate;
    result = candidate + suffix;
  }
  return result;
}

function inquirySubject(lines: SupplierLine[], locale: Locale, catalog: Catalog) {
  const copy = subjectCopy.languages[locale], count = lines.length;
  if (!count) return copy.title;
  const product = catalog[lines[0].product];
  const name = (product ? productName(product, locale) : "").replace(/\s+/g, " ").trim();
  const shortName = name.split(/,|\s+(?:for|para)\s+/i, 1)[0]
    .replace(/^\d+(?:[./-]\d+)*\s*(?:["”″]|英寸|英吋)\s*/, "")
    .replace(/\s+de \d+(?:[.,/-]\d+)* pulgadas?$/i, "").trim();
  const prefix = copy.title + " · ";
  const suffix = count > 1 ? copy.additional.replace("{total}", String(count)).replace("{more}", String(count - 1)) : "";
  const budget = subjectCopy.maxLength - prefix.length - suffix.length;
  let label = shortName || name || copy.item;
  const chars = Array.from(label);
  if (chars.length > budget) {
    const clipped = chars.slice(0, budget - 1).join("");
    const words = chars[budget - 1] === " " ? clipped : clipped.replace(/\s+\S*$/, "");
    label = words.trimEnd() + "…";
  }
  return prefix + label + suffix;
}

export function proposal(lines: SupplierLine[], locale: Locale, catalog: Catalog): SupplierMail {
  const items = supplierItems(lines, locale, catalog);
  const intro = inSource(locale, "Hello,\n\nWe need the following items.", "您好，\n\n我们需要补充以下商品。", "您好，\n\n我們需要補充以下商品。", "Hola,\n\nNecesitamos los siguientes artículos.");
  const question = inSource(locale,
    "Please confirm the available quantity, earliest ship date and estimated delivery date for each item. If shipments are split, please give the quantity and dates for each shipment.\n\nThank you.",
    "请逐项确认可供数量、最早发货日和预计到货日。如需分批供货，请注明每批数量和日期。\n\n谢谢！",
    "請逐項確認可供數量、最早出貨日和預計到貨日。如需分批供貨，請註明每批數量和日期。\n\n謝謝！",
    "Confirmen por artículo la cantidad disponible, la primera fecha de envío y la fecha estimada de entrega. Si hay entregas parciales, indiquen cantidades y fechas por lote.\n\nGracias.");
  return { to: "", subject: inquirySubject(lines, locale, catalog), body: [intro, items.join("\n"), "", question].join("\n"), itemLanguage: locale, itemFormat: "description", subjectFormat: "short" };
}

export function switchSupplierLanguage(mail:SupplierMail, lines:SupplierLine[], current:Locale, target:Locale, catalog:Catalog):SupplierMail {
  const previous=mail.itemLanguage??current;
  if(previous===target)return mail;
  const translations={...mail.translations,[previous]:{subject:mail.subject,body:mail.body}};
  const text=translations[target]??proposal(lines,target,catalog);
  return {...mail,subject:text.subject,body:text.body,itemLanguage:target,itemFormat:"description",subjectFormat:"short",translations};
}

export function replaceSupplierItems(body: string, oldItems: string[], newItems: string[]) {
  if (!oldItems.length) return body;
  return ("\n" + body + "\n").replace("\n" + oldItems.join("\n") + "\n", () => "\n" + newItems.join("\n") + "\n").slice(1, -1);
}

export function upgradeSupplierDraft(mail: SupplierMail, lines: SupplierLine[], locale: Locale, catalog: Catalog): SupplierMail {
  if (mail.subjectFormat === "short" || mail.sentAt || !lines.length) return mail;
  const language = mail.itemLanguage ?? locales.find(lang =>
    mail.subject === legacyTitle(lang) || mail.subject.startsWith(legacyTitle(lang) + " · ")) ?? locale;
  const items = supplierItems(lines, language, catalog);
  const compact = inquirySubject(lines, language, catalog);
  const detailed = mail.subject === legacyDetailedSubject(items, language);
  if (mail.itemFormat === "description") {
    return { ...mail, subjectFormat: "short", subject: detailed ? compact : mail.subject };
  }
  const n = lines.length;
  const oldTitle = n === 1 ? lines[0].product + " × " + (lines[0].needed - lines[0].onHand)
    : inSource(language, n + " models", n + " 个型号", n + " 個型號", n + " modelos");
  const names = new Map<string, string>();
  const oldItems = lines.map((line, i) => {
    const sku = catalog[line.product]?.sku || line.product;
    const label = items[i].slice(0, items[i].lastIndexOf(" × "));
    names.set(line.product, label);
    if (!names.has(sku)) names.set(sku, label);
    return catalog[line.product] ? sku + " · " + items[i] : line.product + " × " + (line.needed - line.onHand);
  });
  // Older drafts used either "SKU × quantity" or "SKU · description × quantity".
  const withoutCodes = (text: string) => text.replace(/\b([A-Z0-9]+(?:-[A-Z0-9]+)+(?:#\d+)?)\b([ \t]+·[ \t]+)?/gi,
    (match, code: string, separator?: string) => {
      const label = names.get(code.toUpperCase());
      return label === undefined ? match : separator ? "" : label;
    });
  const title = legacyTitle(language);
  const standard = detailed || mail.subject === title || mail.subject === title + " · " + oldTitle || mail.subject === legacyDetailedSubject(oldItems, language);
  const body = withoutCodes(mail.body).replace("date for each model.", "date for each item.").replace("请按型号回复可供数量", "请逐项确认可供数量")
    .replace("請按型號回覆可供數量", "請逐項確認可供數量").replace("Confirmen por modelo la cantidad disponible", "Confirmen por artículo la cantidad disponible");
  return { ...mail, itemFormat: "description", subjectFormat: "short", itemLanguage: language, subject: standard ? compact : withoutCodes(mail.subject), body };
}

export const emptyAnswer = (): SupplierAnswer => ({ available: null, ship: "", eta: "", evidence: "", reviewed: false });

function readAnswer(excerpt: string): SupplierAnswer {
  const quantities = new Set<number>();
  for (const pattern of [
    /\b(?:estimated|expected|available)\s+stock(?:\s+quantity)?\s*(?:is|of|[:=])?\s*(\d{1,7})\s*(?:units?|pcs?|pieces?)\b/gi,
    /(?:可供(?:應|应|貨|货|數量|数量)?|可提供|现货|現貨|can (?:supply|provide)|available(?: quantity)?|disponibles?|podemos suministrar)\s*(?:为|為|有|is|de|[:：=])?\s*(\d{1,7})(?![\d.,-]\d|\d)/gi,
    /(?:^|\s)(\d{1,7})\s*(?:units?|pcs?|unidades?)?\s*(?:available|in stock|disponibles?)/gi,
  ]) {
    for (const match of excerpt.matchAll(pattern)) quantities.add(Number(match[1]));
  }
  for (const match of excerpt.matchAll(/(?:有|库存|庫存)\s*(\d{1,7})\s*(?:件|台|个|個|套|把|张|張)/g)) quantities.add(Number(match[1]));
  for(const match of excerpt.matchAll(/有[货貨][，,：:\s]*(\d{1,7})\s*(?:件|台|个|個|套|把|张|張)/g)) quantities.add(Number(match[1]));
  const noStock = /(?:无货|無貨|无现货|無現貨|out of stock|sin existencias)/i.test(excerpt);
  if (noStock) quantities.add(0);
  const date = String.raw`(\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?|\d{1,2}\s*月\s*\d{1,2}\s*[日号號]?|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?)(?!\d)`;
  const dateAfter = (words: string, suffix: string) => {
    const values = new Set<string>();
    for(const pattern of [new RegExp("(?:" + words + ")[\\s:：=]*(?:is|on|el|为|為|是)?\\s*" + date,"gi"),
      new RegExp(date+"\\s*(?:"+suffix+")","gi")]){
      for(const match of excerpt.matchAll(pattern)) values.add(match[1].trim());
    }
    return values.size===1 ? [...values][0] : "";
  };
  return {
    available: quantities.size===1 ? [...quantities][0] : null,
    availableOn: dateAfter("补货日期|補貨日期|back in stock|available on","有货|有貨|可供货|可供貨"),
    ship: dateAfter("最早(?:发货|發貨|出貨)(?:日期|日)?|(?:发货|發貨|出貨)(?:日期|日)?|(?:earliest )?ship(?:ping)?(?: date)?|(?:primer )?env[ií]o","发货|發貨|出貨"),
    eta: dateAfter("预计到货(?:日期|日)?|預計到貨(?:日期|日)?|到[货貨](?:日期|日)?|ETA|(?:estimated )?delivery(?: date)?|arriv(?:es?|al)(?: date)?|entrega(?: estimada)?","到货|到貨|送达|送達"),
    evidence: excerpt, reviewed: false,
  };
}

export function extractSupplierAnswers(body: string, lines: SupplierLine[], catalog:Catalog={}) {
  const models = new Map<string, string | null>();
  for (const {product} of lines) {
    const id = product.toUpperCase(), sku = id.replace(/#\d+$/, "");
    if (id !== sku) models.set(id, product);
    models.set(sku, models.has(sku) ? null : product);
  }
  const normalize=(s:string)=>s.normalize("NFKC").toLowerCase()
    .replace(/[“”″]/g,'"').replace(/\b([dwh])\s+(?=\d)/g,"$1")
    .replace(/\bitem\s*#\s*(?=\d)/g,"").replace(/[,;·]|\.(?=\s|$)/g," ")
    .replace(/\s+/g," ").trim();
  const descriptions=lines.flatMap(({product})=>catalog[product]?locales.map(locale=>({product,label:normalize(catalogDescription(catalog[product],locale))})):[]);
  const blocks = new Map<string, string[]>();
  let product = "";
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^-+\s*(?:original message|forwarded message|原始邮件|原始郵件)|^On .+wrote:|^El .+escribió:|^在.+(?:写道|寫道)[:：]|^(?:发件人|寄件者|From)\s*[:：]/i.test(line)) break;
    if (!line || line.startsWith(">")) { product = ""; continue; }
    const normalized=normalize(line);
    const matches=descriptions.filter(d=>d.label && (normalized===d.label || normalized.startsWith(d.label+" ")));
    const described=new Set(matches.map(d=>d.product));
    const remainder=matches.length?normalized.slice(Math.max(...matches.map(m=>m.label.length))):line;
    const tokens = [...new Set((remainder.match(/\b[A-Z][A-Z0-9&]*-(?=[A-Z0-9#-]*\d)[A-Z0-9]+(?:[-#][A-Z0-9]+)*\b/gi) ?? []).map(s => s.toUpperCase()))];
    if(described.size) product=described.size===1 && !tokens.length?[...described][0]:"";
    else if (tokens.length) product = tokens.length === 1 ? models.get(tokens[0]) ?? "" : "";
    else if (!/^(?:[-*•]\s*)?(?:可供|可提供|现货|現貨|最早发货|最早發貨|最早出貨|发货|發貨|出貨|预计到货|預計到貨|到货|到貨|available\b|(?:estimated|expected) stock\b|(?:earliest )?ship(?:ment|ping)?\b|ETA\b|(?:estimated )?delivery\b|disponibles?\b|(?:primer )?env[ií]o\b|entrega\b)/i.test(line)) product = "";
    if (!product) continue;
    const paragraphs = blocks.get(product) ?? [];
    paragraphs.push(line);
    blocks.set(product, paragraphs);
  }
  const answers:Record<string,SupplierAnswer>={};
  for(const [id,text] of blocks){
    const answer=readAnswer(text.join("\n"));
    if(answer.available!==null || answer.eta || answer.ship || answer.availableOn)answers[id]=answer;
  }
  return answers;
}

export function supplierResult(thread: SupplierThread, product: string) {
  let latest = -1;
  const result = emptyAnswer();
  const sources = { available: -1, ship: -1, eta: -1 };
  thread.replies.forEach((r, index) => {
    const answer = r.answers[product];
    if (!answer) return;
    latest = index;
    if (answer.available !== null) { result.available = answer.available; sources.available = index; }
    if (answer.availableOn)result.availableOn=answer.availableOn;
    if (answer.ship) { result.ship = answer.ship; sources.ship = index; }
    if (answer.eta) { result.eta = answer.eta; sources.eta = index; }
    result.evidence = answer.evidence;
  });
  const relevant = [...new Set([latest, ...Object.values(sources)].filter(i => i >= 0))];
  result.reviewed = relevant.length > 0 && relevant.every(i => thread.replies[i].answers[product].reviewed);
  return { ...result, latest };
}

export function latestSupplierAvailability(threads:Record<string,SupplierThread>,product:string,manufacturer?:string) {
  let newest: {stamp:number;answer:SupplierAnswer;name:string}|undefined;
  for(const thread of Object.values(threads)){
    if(manufacturer && thread.manufacturer?.id!==manufacturer)continue;
    for(const reply of thread.replies){
      const answer=reply.answers[product];
      if(!answer || (answer.available===null && !answer.eta && !answer.availableOn))continue;
      if(!newest || reply.receivedAt>newest.stamp)newest={stamp:reply.receivedAt,answer,name:thread.manufacturer?.name||thread.to};
    }
  }
  return newest;
}

export function answeredCount(thread: SupplierThread) {
  return thread.lines.filter(l => thread.replies.some(r => !!r.answers[l.product])).length;
}

export function manufacturerGroup(thread:SupplierThread) {
  return thread.manufacturer?.id??(thread.delivery?"to:"+thread.to.toLowerCase():"unassigned");
}

export type SupplierMailSource = {sender:string;subject:string;body:string;mid:string;reply_to:string;refs:string[];sentAt:number|null};

export function referencedThread(source:SupplierMailSource, threads:Record<string,SupplierThread>) {
  const parents=[...(source.reply_to.match(/<[^<>\s]+>/g)??[]).reverse(), ...[...source.refs].reverse()];
  for(const parent of parents) {
    const matches=Object.entries(threads).filter(([,s])=>s.messageId===parent||s.replies.some(r=>r.id===parent));
    if(matches.length)return matches.length===1?matches[0][0]:"";
  }
  return "";
}

export function appendSupplierReply(thread:SupplierThread,reply:SupplierReply) {
  if(thread.replies.some(r=>r.id===reply.id))return thread;
  return {...thread,replies:[...thread.replies,reply].sort((a,b)=>a.receivedAt-b.receivedAt)};
}

export function replyFromFile(source:SupplierMailSource,thread:SupplierThread,catalog:Catalog={}):SupplierReply {
  const body=source.body.trim().replace(/\r\n/g,"\n");
  const receivedAt=Math.min(source.sentAt??Date.now(),Date.now());
  return {id:source.mid,sender:source.sender,subject:source.subject,body,receivedAt,answers:extractSupplierAnswers(body,thread.lines,catalog)};
}

export function sampleReply(lines: SupplierLine[], locale: Locale) {
  return lines.slice(0, Math.max(1, lines.length - 1)).map((l, i) => {
    const qty = l.needed - l.onHand;
    const ship = "2026-12-07", eta = "2026-12-12";
    return l.product + " — " + inSource(locale,
      "Available quantity: " + qty + ", ship date: " + ship + (i % 2 ? "" : ", ETA: " + eta),
      "可供 " + qty + " 件，最早发货日 " + ship + (i % 2 ? "" : "，预计到货日 " + eta),
      "可供 " + qty + " 件，最早出貨日 " + ship + (i % 2 ? "" : "，預計到貨日 " + eta),
      "Disponibles: " + qty + ", envío: " + ship + (i % 2 ? "" : ", entrega: " + eta));
  }).join("\n");
}
