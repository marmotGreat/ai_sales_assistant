import { createContext, useContext } from "react";
import type { CartRow, FloorPlan, Piece, Room } from "../lib/model";

export type Variant = "queue" | "folio" | "flow";
export type RoomStep = "setup" | "layout";
export type Screen = "home" | "dashboard" | "shortages" | "projects" | "project" | "inbox" | "review" | "room" | "catalog" | "suppliers" | "quotes" | "logs" | "tasks" | "needs" | "order" | "options" | "verification";
export const locales = ["en", "zh-CN", "zh-TW", "es"] as const;
export type Locale = (typeof locales)[number];
export type Text = readonly [string, string, string, string];
export const demoVideoLabel: Text = ["Product Tour", "产品导览", "產品導覽", "Visita al producto"];
export function siteLocale(requested: string | null, preferenceKey = "lx-interface-locale"): Locale {
  if (locales.includes(requested as Locale)) return requested as Locale;
  try {
    const saved = localStorage.getItem(preferenceKey) as Locale;
    if (locales.includes(saved)) return saved;
  } catch { /* The URL still works when browser storage is disabled. */ }
  return "en";
}
export function rememberLocale(locale: Locale, preferenceKey = "lx-interface-locale") {
  try { localStorage.setItem(preferenceKey, locale); } catch { /* Optional preference. */ }
}
export const LocaleContext = createContext<Locale>("en");
export function useText() {
  const locale = useContext(LocaleContext);
  return (...labels: Text) => labels[locales.indexOf(locale)];
}
export const labels: Record<Screen, Text> = {
  home: ["Workspace", "工作台", "工作台", "Espacio de trabajo"],
  dashboard:["Dashboard","数据看板","數據看板","Panel de indicadores"],
  shortages:["Shortages","缺货信息","缺貨資訊","Faltantes"],
  tasks:["AI Intake","AI识别录入","AI辨識輸入","Registro con IA"],
  needs:["Purchase Request","录入采购需求","輸入採購需求","Registrar una solicitud"],
  order:["Your order","订单录入","訂單輸入","Tu pedido"],
  options:["Options","选配材质","選配材質","Opciones"],
  verification:["Stock Check","库存确认","庫存確認","Confirmar stock"],
  projects:["Projects","我的项目","我的專案","Mis proyectos"],
  project:["Project inquiries","项目询价","專案詢價","Consultas del proyecto"],
  inbox:["Incoming mail","待归属来信","待歸屬來信","Correo por asignar"],
  room: ["Room Studio", "房间编辑器", "房間編輯器", "Editor de planos"],
  review: ["Inquiry review", "询价核对", "詢價核對", "Revisar consulta"],
  catalog: ["Catalog", "商品与库存", "商品與庫存", "Productos e inventario"],
  suppliers: ["Supplier Stock", "供应商库存确认", "供應商庫存確認", "Confirmar stock con proveedores"],
  quotes: ["Quotes", "报价记录", "報價記錄", "Historial de cotizaciones"],
  logs: ["Activity", "操作记录", "操作紀錄", "Registro de actividad"],
};
export type Stage = "received" | "classified" | "parsed" | "ready";
export const stageText: Record<Stage, Text> = {
  received: ["Email received", "已收件", "已收件", "Correo recibido"],
  classified: ["Inquiry identified", "已判定为询价", "已判定為詢價", "Consulta identificada"],
  parsed: ["Evidence extracted", "已提取原文证据", "已擷取原文證據", "Evidencia extraída"],
  ready: ["Extraction ready", "已提取需求", "已擷取需求", "Extracción lista"],
};
export type Status = "pending" | "processing" | "unassigned" | "draft" | "sent";
export const statusText: Record<Status, Text> = {
  pending: ["Needs my review", "待我处理", "待我處理", "Por revisar"],
  processing: ["AI processing", "AI 处理中", "AI 處理中", "IA en proceso"],
  unassigned:["Awaiting project","待归属来信","待歸屬來信","Por asignar"],
  draft: ["Draft", "草稿", "草稿", "Borrador"],
  sent: ["Sent", "已发送", "已傳送", "Enviada"],
};
export type SourceLang = "es" | "en" | "zh-CN" | "zh-TW";
export type Mapping={header:number;sku:number;qty:number;description:number};
export type Sheet={name:string;rows:string[][];merges:string[];mapping:Mapping};
export type DocumentSource={kind:"text"|"workbook";name:string;lang:SourceLang;text?:string;translation?:string;sheets?:Sheet[];extractionVersion?:number;extracted?:import("./sources").Evidence[]};
export type Inquiry = { id: string; project: string; projectId?:string; floorPlan?:FloorPlan; client?:string; docs?:DocumentSource[];created?:number;readStarted?:number;awaitingExtraction?:boolean;recognition?:{started:number;processed:number;durationMs:number;count:number;engine:string}; sender: string; initials: string; lang: SourceLang; subject: string; qty: number; attachments: number; time: string; owner: string; triage?:{kind:"inquiry"|"revision"|"review";evidence:string;engine:string};notice?:string };
export type Project={id:string;name:string;created:number};
export function hasIncomingSource(q: Inquiry) {
  return !q.floorPlan && (!q.docs || q.docs.some(doc => doc.kind === "text" ? !doc.name : q.sender !== q.owner));
}
export function presetIndex(id:string){return /^P-24\d\d$/.test(id)?(Number(id.slice(2))-2401)%3:-1;}
export type LocalStock={qty:number|null;eta:string;unit:number;changed:number};
export type Manufacturer={id:string;name:string};
export type WorkspaceData={projects:Project[];assignments:Record<string,string>;imported:Inquiry[];stock:Record<string,LocalStock>;edits:Record<string,Record<string,unknown>>;history:Record<string,EventEntry[]>;manufacturers:Manufacturer[];productManufacturers:Record<string,string>;sharedRecords?:Record<string,Record<string,unknown>>;
  supplierSender?:string;supplierDeliveries?:Record<string,SupplierThread>;unresolvedSupplierMail?:{project:string;inquiry:string;messageId:string;from:string;to:string;subject:string}[];
  unresolvedCustomerMail?:{id:string;inquiry:string;to:string}[]};
export const blankWorkspace=():WorkspaceData=>({projects:[],assignments:{},imported:[],stock:{},edits:{},history:{},manufacturers:[],productManufacturers:{}});
export type CheckRow=CartRow & {status:"pending"|"available"|"short"|"out"|"unknown"|"unavailable";unit?:number|null;onHand?:number|null;changed?:number;checked?:number;eta?:string};
export type CheckBatch={id:string;project:string;created:number;rows:CheckRow[];done:number;total:number};
type Seed = [string,string,string,SourceLang,string,number,number,string];
const seeds: Seed[] = [
  ["Casa Norte","Elena Ruiz","CN","es","Solicitud de cotización · cocina principal",12,2,"09:42"],
  ["Northline Hotel","Oliver Grant","NH","en","Work tables for the breakfast kitchen",4,1,"09:36"],
  ["禾日餐饮","林佳","禾","zh-CN","新店备餐区工作台询价",6,1,"09:28"],
  ["Atelier Aube","Maya Chen","AA","en","Revised prep station quantities",3,0,"09:12"],
  ["山隅餐廳","陳怡安","山","zh-TW","中央廚房工作檯詢價",8,2,"08:56"],
  ["Mercado Sur","Diego Vidal","MS","es","Equipamiento para la nueva sede",5,1,"08:41"],
  ["Common Ground","Nora Bell","CG","en","Cafe expansion · equipment request",2,1,"09:45"],
  ["Mesa Alta","Ana Vidal","MA","es","Precio y existencias de mesas de trabajo",7,0,"09:44"],
  ["澄禾酒店","周晴","澄","zh-CN","后厨改造设备报价",8,1,"09:43"],
  ["Studio Pico","Pablo Martín","SP","es","Mesas para el taller",2,1,"08:15"],
  ["Elm House","Sarah Cole","EH","en","Pantry renovation estimate",3,0,"08:04"],
  ["Hearth & Table","Jo Evans","HT","en","Kitchen equipment inquiry",2,1,"09:50"],
  ["Luna Hotel","Bruno Gil","LH","es","Solicitud de precio para cocina",3,1,"09:35"],
  ["Piazza Verde","Rosa León","PV","es","Nueva consulta · mesas para la cocina",4,1,"09:39"],
];
export const inquiries: Inquiry[] = seeds.map(([project,sender,initials,lang,subject,qty,attachments,time], i) =>
  ({ id: "I-"+(2401+i), project,sender,initials,lang,subject,qty,attachments,time,owner: i===12 ? "Lena Park" : "Alex Morgan" }));
export const tableSku = "MET-WTH-2430";
export const sinkSku = "MET-UBS-118";
export type QuoteLine = CartRow & {unit:number;name?:string;description?:string;modelId?:string;category?:string};
export type MailMessage={mid:string;inquiry:string|null;direction:"in"|"out";kind:"original"|"question"|"quote"|"reply";sender:string;subject:string;body:string;stamp:number;parent:string;method:string;docs:DocumentSource[];attachments?:{filename:string;contentType:string}[];snapshot:{id:string;version:number;total:number;recipient?:string;replyLanguage?:SourceLang;discount?:number;buyer?:Buyer|null;rows:QuoteLine[]}|null};
export type ThreadData={root:string;mailbox:string;messages:MailMessage[];answers:{mid:string;sku:string;qty:number;excerpt:string}[]};
export type Scenario = {token:string;start:number;stages:Record<string,Stage>;events:Record<string,Partial<Record<Stage,number>>>;mail?:{unlinked:number;revision:number;byInquiry:Record<string,{count:number;stamp:number}>};
  live?:boolean;sharedDemo?:boolean;includeSamples?:boolean;deepseek?:boolean;recordsVersion?:number;inbox?:{recognizedReplies?:number;address:string;intervalSeconds:number;busy:boolean;checked:number;error:string;total:number|null;unseen:number|null;counts:Record<string,number>}};
export type EventEntry = {when:number; actor:string; action:"confirm"|"draft"|"send"|"emailDraftDiscarded"|"layout"|"stock"|"assign"|"project"|"import"|"checkStart"|"checkRow"|"receive"|"link"|"message"|"answer"|"reviewFields"|"supplierInquiry"|"supplierSent"|"supplierReply"|"manufacturer"|"aiClassify"|"aiExtract"|"aiDraft"; before:string; after:string; source?:string};
export type DemoQuote = { id:string; parent:string;projectId?:string;verification?:CheckBatch;buyer?:Buyer;order?:OrderDraft;needsCheck?:boolean;revisedFrom?:string; name:string; rows:QuoteLine[]; discount:number; total:number; created:number;generatedAt?:number; sent?:boolean;sentAt?:number;sentMethod?:string;version?:number;outgoing?:string;recipient?:string;sentLanguage?:SourceLang };
export function quoteProjectId(quote: DemoQuote, assignments: WorkspaceData["assignments"]) {
  return quote.projectId || quote.verification?.project || assignments[quote.parent] ||
    (quote.parent.startsWith("room-") ? quote.parent.slice(5) : "");
}
export type SavedRoom = {name:string;projectId?:string;room:Room;items:Piece[];when:number};
export type Buyer = "restaurant" | "contractor" | "group" | "dealer";
export type OrderLine = CartRow & {key:string;requested:string};
export type OrderDraft = {buyer:Buyer;cart:OrderLine[];roomMaterialsIncluded?:boolean;discountOverride?:number;quoteId?:string};
export type SupplierMail = {to:string;subject:string;body:string;sentAt?:number;itemLanguage?:Locale;translations?:Partial<Record<Locale,{subject:string;body:string}>>;itemFormat?:"description";subjectFormat?:"short"};
export type SupplierLine = {product:string;needed:number;onHand:number};
export type SupplierAnswer = {available:number|null;availableOn?:string;ship:string;eta:string;evidence:string;reviewed:boolean};
export type SupplierReply = {id:string;sender:string;subject:string;body:string;receivedAt:number;answers:Record<string,SupplierAnswer>;answerEngine?:string;closedAnswers?:Record<string,SupplierAnswer>};
export type SupplierThread = SupplierMail & {manufacturer?:Manufacturer;messageId?:string;from?:string;delivery?:"smtp"|"simulated";sentAt:number;project:string;inquiry:string;lines:SupplierLine[];replies:SupplierReply[]};
export type QuoteReplyDraft={parent?:string;to?:string;language?:SourceLang;bodies?:Partial<Record<SourceLang,string>>};
export type UserData = {confirmed:Record<string,number>;quotes:DemoQuote[];quoteReplies?:Record<string,QuoteReplyDraft>;history:Record<string,EventEntry[]>;stock:Record<string,{qty:number|null;eta:string}>;layouts:SavedRoom[];orders?:Record<string,OrderDraft>;supplierMail?:Record<string,SupplierMail>;supplierRecipients?:Record<string,string>;supplierThreads?:Record<string,SupplierThread>;supplierSelections?:Record<string,string[]>;supplierExclusions?:Record<string,string[]>};
export const seedUser = (): UserData => ({confirmed:{},quotes:[],history:{},stock:{[tableSku]:{qty:18,eta:""},[sinkSku]:{qty:4,eta:""}},layouts:[]});
export function disposition(q:Inquiry, scenario:Scenario|null, data:UserData):Status {
  if(q.awaitingExtraction)return "processing";
  const lastReply=scenario?.mail?.byInquiry[q.id]?.stamp || 0;
  const quote=data.quotes.find(item=>{
    if(item.parent!==q.id)return false;
    if((item.generatedAt??item.created)>=lastReply)return true;
    // Older drafts kept their creation time when regenerated. Their generation event contains the quote ID.
    return item.generatedAt===undefined && data.history[q.id]?.some(event=>
      event.action==="draft" && event.when>=lastReply &&
      (event.after===item.id || event.after.startsWith(item.id+" · ")));
  });
  if(quote) return quote.sent?"sent":"draft";
  if(["I-2407","I-2408","I-2409","I-2412"].includes(q.id) && scenario?.stages[q.id]!=="ready") return "processing";
  if(!q.projectId) return "unassigned";
  return "pending";
}
export type IntakeStatus = "pending" | "processed";
export function identifiedInquiryCount(counts: Record<string, number>): number {
  return (counts.extracted ?? 0) + (counts.inquiry ?? 0) + (counts.revision ?? 0);
}
export const intakeStatusText: Record<IntakeStatus, Text> = {
  pending: ["Pending", "待处理", "待處理", "Pendiente"],
  processed: ["Processed", "已处理", "已處理", "Procesada"],
};
export function intakeStatus(q: Inquiry, data: UserData, scenario: Scenario|null): IntakeStatus {
  const stage = disposition(q, scenario, data);
  return stage === "draft" || stage === "sent" ? "processed" : "pending";
}
export function intakeInquiries(list: readonly Inquiry[], status: IntakeStatus, data: UserData, scenario: Scenario|null) {
  return list.filter(q => !q.floorPlan && intakeStatus(q, data, scenario) === status);
}
export function visible(q:Inquiry,s:Scenario|null) { return q.id!=="I-2412" || Boolean(s?.stages[q.id]); }
export const conflict = (q:Inquiry) => q.id==="I-2401";
export function inSource(l:SourceLang,...words:Text) { return words[locales.indexOf(l)]; }
export function attachmentNames(q:Inquiry) {
  if(q.docs)return q.docs.filter(d=>d.kind==="workbook").map(d=>d.name);
  const first=inSource(q.lang,"Equipment.xlsx","设备清单.xlsx","設備清單.xlsx","Equipamiento.xlsx");
  const second=inSource(q.lang,"Delivery.xlsx","交付清单.xlsx","交付清單.xlsx","Entrega.xlsx");
  return [first,second].slice(0,q.attachments);
}
export function sourceLines(q:Inquiry,lang:SourceLang=q.lang) {
  return [
    inSource(lang,"Hello Alex,","Alex 你好，","Alex 您好，","Hola, Alex:"),
    inSource(lang,`Please quote ${q.qty} work tables, model ${tableSku}, for ${q.project}.`,`请给 ${q.project} 报价，型号 ${tableSku} 的工作台共 ${q.qty} 台。`,`請為 ${q.project} 報價，型號 ${tableSku} 的工作檯共 ${q.qty} 臺。`,`Necesitamos una cotización para ${q.qty} mesas de trabajo modelo ${tableSku} para ${q.project}.`),
    ...(q.attachments===2?[inSource(lang,`We also need 2 hand sinks, model ${sinkSku}.`,`另外需要 2 台洗手池，型号为 ${sinkSku}。`,`另外需要 2 臺洗手槽，型號為 ${sinkSku}。`,`También necesitamos 2 lavamanos, modelo ${sinkSku}.`)]:[]),
    inSource(lang,"Please confirm unit prices and current stock.","请确认单价和当前库存。","請確認單價和目前庫存。","¿Podrían confirmar los precios unitarios y las existencias actuales?"),
    inSource(lang,"Thank you,","谢谢，","謝謝，","Muchas gracias,"),
  ];
}
export const langNames:Record<Locale,string>={en:"English","zh-CN":"简体中文","zh-TW":"繁體中文",es:"Español"};
export type SourceFocus = {tab:number;anchor:string;sheet?:number;range?:[number,number];resultSource?:{tab:number;sheet:number}};
