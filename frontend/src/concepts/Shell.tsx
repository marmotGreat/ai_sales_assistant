import { ArrowRight, Bot, ChevronDown, Frame, Globe2, LogOut, Shapes } from "lucide-react";
import { useState } from "react";
import { langNames, labels, locales, titles, useText, variants, type Locale, type Screen, type Variant } from "./model";
import { useDesk } from "./context";
import { WorkspaceNavigation } from "./WorkspaceNavigation";
import { StepBack } from "./StepBack";
import { readyMadeRooms } from "../lib/readyMadeRooms";

export function Brand(){return <span className="lx-brand"><Bot aria-hidden="true"/><b>AI<span> Sales Agent</span></b></span>}
export function Drawing({index=0,detail=false,furnished=true}:{index?:number;detail?:boolean;furnished?:boolean}){
  const {catalog}=useDesk();
  const p=readyMadeRooms[index%3], w=p.widthFt*12,h=p.depthFt*12;
  return <svg className="lx-drawing" viewBox={[-34,-32,w+68,h+66].join(" ")} aria-hidden="true">
    <g stroke="currentColor" fill="none" opacity=".42" strokeWidth="1"><path d={`M0 -14H${w}M0 -19v10M${w} -19v10M-14 0V${h}M-18 0h9M-18 ${h}h9`}/></g>
    <rect x="0" y="0" width={w} height={h} fill="white" stroke="currentColor" strokeWidth="4"/>
    {furnished && p.items.map((item,i)=>{
      const product=catalog[item.product];
      return product?.widthIn && product.depthIn ? <rect key={i} x={item.x} y={item.y} width={product.widthIn} height={product.depthIn} rx="2" fill="#e8ecea" stroke="currentColor" strokeWidth="1.7"/> : null;
    })}
    <path stroke="white" strokeWidth="6" d={`M${w/2-18} ${h}h36`}/><path stroke="currentColor" fill="none" strokeWidth="1" d={`M${w/2-18} ${h}v-36a36 36 0 0 1 36 36`}/>
    {detail&&<text x={w/2} y={-19} textAnchor="middle" fontSize="9" fill="currentColor">{p.widthFt}′–0″</text>}
  </svg>
}
export function Language({value,onChange}:{value:Locale;onChange:(s:Locale)=>void}){
  return <label className="lx-language"><Globe2 size={15}/><select aria-label="Language" value={value} onChange={e=>onChange(e.target.value as Locale)}>{locales.map(l=><option value={l} key={l}>{langNames[l]}</option>)}</select><ChevronDown size={12}/></label>
}
export function Shell({ children, setLang, compare }: {
  children: React.ReactNode; setLang: (lang: Locale) => void; compare: () => void;
}) {
  const d = useDesk(), t = useText();
  const compareLabel = t("Compare designs", "比较三套方案", "比較三套方案", "Comparar diseños");
  const role = t("Sales", "销售", "銷售", "Ventas");
  const identity = d.scenario?.live ? role : "Alex Morgan · " + role;

  return <div className={"lx-shell lx-" + d.variant + " lx-page-" + d.screen}>
    <header className="lx-top">
      <button className="lx-logo-button" aria-label={"AI Sales Agent · " + t(...labels.home)} onClick={() => d.go("home")}><Brand/></button>
      <WorkspaceNavigation/>
      <div className="lx-top-tools">
        {d.scenario && !d.scenario.live && <button className="lx-compare-designs" onClick={compare} aria-label={compareLabel} title={compareLabel}><Shapes size={16}/></button>}
        <Language value={d.locale} onChange={setLang}/>
        {d.scenario?.live&&<form method="post" action="/logout"><button type="submit" aria-label={t("Sign out","退出登录","登出","Cerrar sesión")} title={t("Sign out","退出登录","登出","Cerrar sesión")}><LogOut size={16}/></button></form>}
        <span className="lx-mini-avatar" role="img" title={identity} aria-label={identity}>{d.scenario?.live ? "SA" : "AM"}</span>
      </div>
    </header>
    {d.error && <div role="alert" className="lx-error">{t("The local service is unavailable.", "本地服务暂时不可用。", "本機服務暫時無法使用。", "El servicio local no está disponible.")}
      <button onClick={d.reload}>{t("Reconnect", "重新连接", "重新連線", "Reconectar")}</button></div>}
    <main className="lx-main">
      {["dashboard","shortages","inbox","catalog","logs"].includes(d.screen)&&<StepBack className="lx-back lx-workspace-back"/>}
      {children}
    </main>
  </div>;
}
export const referenceLinks = {
  queue:["Linear Triage","https://linear.app/docs/triage"],
  folio:["Notion Gallery","https://www.notion.com/help/galleries"],
  flow:["GitHub Projects","https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-board-layout"],
};
export function Gallery({lang,setLang,enter}:{lang:Locale;setLang:(l:Locale)=>void;enter:(v:Variant,s?:Screen)=>void}){
  const t=useText(),[preview,setPreview]=useState<"home"|"room">("home");
  const notes={
    queue:[t("Process inquiries in order, opening the source and the first decision in one click.","适合每天集中处理询价。点待办数字就能核对第一封邮件，连续处理少切页。","適合每日集中處理詢價。點待辦數字就能核對第一封郵件。","Revisa las consultas en orden y abre la primera decisión en un clic."),t("Canvas and inspector","画布与属性面板","畫布與屬性面板","Lienzo e inspector")],
    folio:[t("Keep each client’s correspondence, floor plan and quotation together for project reviews.","适合跟客户讨论整店方案。邮件、房间图和报价归在同一项目下。","適合與客戶討論整店方案。郵件、平面圖與報價歸在同一專案。","Reúne correo, plano y cotización por proyecto para revisarlos con el cliente."),t("Drawing sheet and revisions","图纸与保存版本","圖紙與儲存版本","Plano y versiones")],
    flow:[t("See where work is waiting and inspect the evidence behind each handoff.","适合销售主管定位积压。沿状态列进入询价，逐步追踪证据和人工修改。","適合銷售主管定位積壓。沿狀態欄檢查詢價與人工修改。","Detecta esperas y revisa las pruebas de cada transición."),t("Spatial checks and resolution","空间检查与定位","空間檢查與定位","Comprobaciones del espacio")],
  };
  return <div className="lx-gallery"><header><Brand/><Language value={lang} onChange={setLang}/></header><div className="lx-gallery-head"><span className="lx-caps">LX / {t("Design review","方案评审","方案評審","Revisión de diseño")}</span><h1>{t("One workspace, three directions.","一套销售流程，三种工作方式。","一套銷售流程，三種工作方式。","Un flujo de ventas, tres diseños.")}</h1><p>{t("Compare the same inquiries, room sizes and price book in each design.","用同一批询价、三种房型和同一本商品目录，实际比较操作体验。","以同一批詢價、三種房型與同一本商品目錄，比較操作體驗。","Compara las mismas consultas, planos y catálogo en cada diseño.")}</p></div>
    <div className="lx-gallery-tabs lx-segment"><button className={preview==="home"?"on":""} onClick={()=>setPreview("home")}>{t("Workspaces","工作台预览","工作台預覽","Espacios de trabajo")}</button><button className={preview==="room"?"on":""} onClick={()=>setPreview("room")}>{t(...labels.room)}</button></div>
    <div className="lx-concept-grid">{variants.map((v,i)=><article key={v} className={"lx-concept-card sample-"+v}><button onClick={()=>enter(v,preview)} className="lx-shot" aria-label={t(...titles[v])}><img src={"/concept-previews/"+v+(preview==="room"?"-room":"")+".webp"} alt={t(...titles[v])}/></button><div className="lx-concept-copy"><div className="lx-caps">{["INBOX","FOLIO","FLOW"][i]}</div><h2>{t(...titles[v])}</h2><p>{notes[v][0]}</p><div className="lx-card-links"><button className="lx-dark" onClick={()=>enter(v)}>{t("Open workspace","进入工作台","進入工作台","Abrir espacio")}<ArrowRight size={16}/></button><button onClick={()=>enter(v,"room")}><Frame size={15}/>{t(...labels.room)}</button></div><small>{notes[v][1]} · <a target="_blank" rel="noreferrer" href={referenceLinks[v][1]}>{referenceLinks[v][0]} ↗</a></small></div></article>)}</div></div>
}
