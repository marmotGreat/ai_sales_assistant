import { LogOut } from "lucide-react";
import { useEffect, useRef } from "react";
import { labels, useText, type Locale } from "./model";
import { Language } from "./Language";
import { useDesk } from "./context";
import { WorkspaceNavigation } from "./WorkspaceNavigation";
import { DemoVideo } from "./DemoVideo";
import { StepBack } from "./StepBack";
import { readyMadeRooms } from "../lib/readyMadeRooms";
import { extent } from "../lib/model";

export function Brand(){return <span className="lx-brand"><img src="/nineclaw-logo.webp" alt="NineClaw" width="36" height="36"/><b>AI<span> Sales Agent</span></b></span>}
export function Drawing({index=0,detail=false,furnished=true}:{index?:number;detail?:boolean;furnished?:boolean}){
  const {catalog}=useDesk();
  const p=readyMadeRooms[index%3], w=p.widthFt*12,h=p.depthFt*12;
  return <svg className="lx-drawing" viewBox={[-34,-32,w+68,h+66].join(" ")} aria-hidden="true">
    <g stroke="currentColor" fill="none" opacity=".42" strokeWidth="1"><path d={`M0 -14H${w}M0 -19v10M${w} -19v10M-14 0V${h}M-18 0h9M-18 ${h}h9`}/></g>
    <rect x="0" y="0" width={w} height={h} fill="white" stroke="currentColor" strokeWidth="4"/>
    {furnished && p.items.map((item,i)=>{
      const product=catalog[item.product];
      if (!product?.widthIn || !product.depthIn) return null;
      const size=extent(product,item.rotation ?? 0);
      return <rect key={i} x={item.x} y={item.y} width={size.w} height={size.h} rx="2" fill="#e8ecea" stroke="currentColor" strokeWidth="1.7"/>;
    })}
    <path stroke="white" strokeWidth="6" d={`M${w/2-18} ${h}h36`}/><path stroke="currentColor" fill="none" strokeWidth="1" d={`M${w/2-18} ${h}v-36a36 36 0 0 1 36 36`}/>
    {detail&&<text x={w/2} y={-19} textAnchor="middle" fontSize="9" fill="currentColor">{p.widthFt}′–0″</text>}
  </svg>
}
export { Language };
function AccountMenu() {
  const t = useText();
  const menu = useRef<HTMLDetailsElement>(null);
  const account = t("Account menu", "账户菜单", "帳戶選單", "Menú de cuenta");

  useEffect(() => {
    function dismissOutside(event: PointerEvent) {
      const panel = menu.current;
      if (panel?.open && event.target instanceof Node && !panel.contains(event.target)) panel.open = false;
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, []);

  return <details className="lx-account-menu" ref={menu}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}
    onKeyDown={event => {
      if (event.key === "Escape" && event.currentTarget.open) {
        event.stopPropagation();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }
    }}>
    <summary className="lx-mini-avatar" aria-label={account} title={account}>SA</summary>
    <form className="lx-account-popover" method="post" action="/logout">
      <button type="submit"><LogOut size={16} aria-hidden="true"/>{t("Sign out", "退出登录", "登出", "Cerrar sesión")}</button>
    </form>
  </details>;
}

export function Shell({ children, setLang, videoOpen, openVideo }: {
  children: React.ReactNode; setLang: (lang: Locale) => void; videoOpen: boolean; openVideo: () => void;
}) {
  const d = useDesk(), t = useText();

  return <div className={"lx-shell lx-" + d.variant + " lx-page-" + (videoOpen ? "video" : d.screen)}>
    <header className="lx-top">
      <div className="lx-top-start">
        <button className="lx-logo-button" aria-label={"NineClaw · AI Sales Agent · " + t(...labels.home)} onClick={() => d.go("home")}><Brand/></button>
      </div>
      <WorkspaceNavigation videoOpen={videoOpen} openVideo={openVideo}/>
      <div className="lx-top-tools">
        <Language value={d.locale} onChange={setLang}/>
        <AccountMenu key={d.screen}/>
      </div>
    </header>
    {!videoOpen && d.error && <div role="alert" className="lx-error">{t("The local service is unavailable.", "本地服务暂时不可用。", "本機服務暫時無法使用。", "El servicio local no está disponible.")}
      <button onClick={d.reload}>{t("Reconnect", "重新连接", "重新連線", "Reconectar")}</button></div>}
    <main className="lx-main" hidden={videoOpen}>
      {["dashboard","shortages","inbox","catalog","logs"].includes(d.screen)&&<StepBack className="lx-back lx-workspace-back"/>}
      {children}
    </main>
    {videoOpen && <DemoVideo onBack={d.back}/>}
  </div>;
}
