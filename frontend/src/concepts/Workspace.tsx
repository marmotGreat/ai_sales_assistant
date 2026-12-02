"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hasGeneratedManualSubject } from "./manualQuotationTitle";
import { type CartRow, type Catalog, type Product, uid } from "../lib/model";
import { DeskContext } from "./context";
import { isModuleHome, isOrderStep, orderEntry, previousStep, routeProjectId, routeSearch, sameStep, stepDepth, type Route } from "./stepHistory";
import { Shell } from "./Shell";
import { Home } from "./Home";
import { LoadingState } from "./LoadingState";
import { TaskList } from "./TaskList";
import { AssignMailDialog } from "./AssignMailDialog";
import { NeedsPage } from "./NeedsPage";
import { SalesOrder, SalesOptions, SalesVerification } from "./SalesOrder";
import { consolidate, quoteTotal } from "./ordering";
import { type Buyer, type OrderDraft } from "./model";
import { Dashboard } from "./Dashboard";
import { InboxPage, IntakeDialog, ProjectPage, ProjectsPage } from "./Projects";
import { RoomStudio } from "./RoomStudio";
import { ProjectOverview } from "./ProjectOverview";
import { CatalogPage } from "./Tools";
import { ActivityLog } from "./ActivityLog";
import { QuotesPage } from "./QuotesPage";
import { SupplierSummaryPage } from "./SupplierSummaryPage";
import { ShortagesPage } from "./ShortagesPage";
import { migrateSupplierMail, restoreSupplierDeliveries } from "./supplierMail";
import { useServerRecords, withSharedRecords } from "./useServerRecords";
import { blankWorkspace, disposition, hasIncomingSource, inquiries, labels, locales, LocaleContext, quoteProjectId, seedUser, tableSku, useText, visible, type CheckBatch, type DemoQuote, type Locale, type RoomStep, type Scenario, type Screen, type SourceFocus, type UserData, type Variant, type WorkspaceData } from "./model";
import { quoteReply } from "./quoteReply";
import { siteLocale, rememberLocale } from "./model";

const start:Route={screen:"home",locale:"en",id:"I-2401",quote:"",pid:"P-2401",roomStep:"setup"};
function routeFromUrl(p:URLSearchParams):Route{
  const s=p.get("screen") as Screen,l=p.get("lang") as Locale;
  const screen=s==="options"&&location.hash==="#supplier-inquiries"?"verification":s==="review"?"project":s&&Object.hasOwn(labels,s)?s:start.screen;
  const step=p.get("step"),quote=p.get("quote")||"";
  return {screen,locale:siteLocale(l),id:(s==="tasks"?p.get("status"):p.get("id"))||"",pid:p.get("project")||"",quote,roomStep:step==="layout"&&p.get("project")?"layout":"setup",
    video:p.get("demo")==="video",compose:screen==="quotes"&&!!quote&&history.state?.lxGeneratedQuote===quote,
    mail:screen==="tasks"||screen==="order"?p.get("mail")||undefined:undefined,entry:orderEntry(p.get("entry"))};
}
export default function Workspace(){
  const [r,setR]=useState(start),[initialized,init]=useState(false);
  const selectedLocale=useRef<Locale>();
  const activeRoute=useRef(start);
  useEffect(()=>{
    const read=()=>{
      const params=new URLSearchParams(location.search);
      const route=routeFromUrl(params);
      params.delete("compare");
      params.set("view","queue");
      if(selectedLocale.current && route.locale!==selectedLocale.current){
        route.locale=selectedLocale.current;
        params.set("lang",route.locale);
      }
      const search="?"+params.toString();
      if(search!==location.search || history.state?.lxDeskDepth===undefined){
        history.replaceState({...history.state,lxDeskDepth:stepDepth()},"",location.pathname+search+location.hash);
      }
      selectedLocale.current=route.locale;activeRoute.current=route;setR(route);init(true);
    };
    read();addEventListener("popstate",read);return ()=>removeEventListener("popstate",read);
  },[]);
  useEffect(()=>{if(initialized){document.documentElement.lang=r.locale;rememberLocale(r.locale)}},[initialized,r.locale]);
  function nav(values:Partial<Route>,replace=false){
    const from=activeRoute.current;
    // A request may finish after the user has already gone back to another step.
    if(!sameStep(r,from))return;
    const next={...from,...values};
    if (values.screen && values.video === undefined) next.video = false;
    next.compose=next.screen==="quotes"&&!!next.quote&&(values.compose??(from.quote===next.quote&&!!from.compose));
    const search=routeSearch(next),same=sameStep(from,next);
    const hash=from.video&&next.video?location.hash:"";
    if(location.search!==search||location.hash!==hash||!!from.compose!==next.compose){
      const url=location.pathname+search+hash;
      // First-send access belongs to the generated step in this tab, never to a shared quotation URL.
      const lxGeneratedQuote=next.compose?next.quote:undefined;
      if(same)history.replaceState(history.state,"",url);
      else if(replace)history.replaceState({...history.state,lxDeskFields:undefined,lxDeskFocus:undefined,lxGeneratedQuote},"",url);
      else {
        if(from.screen==="room" && from.roomStep==="setup" && from.pid!==next.pid &&
           next.screen==="room" && next.roomStep==="layout" && next.pid){
          // Back returns to setup for the project selected for this layout.
          history.replaceState(history.state,"",location.pathname+routeSearch({...from,pid:next.pid}));
        }
        history.pushState({lxDeskDepth:stepDepth()+1,lxGeneratedQuote},"",url);
      }
    }
    selectedLocale.current=next.locale;activeRoute.current=next;setR(next);
    if(!same)window.scrollTo(0,0);
  }
  return <LocaleContext.Provider value={r.locale}><div className="studio" lang={r.locale}>{initialized?<Desk variant="queue" r={r} nav={nav}/>:<LoadingState className="lx-loading"/>}</div></LocaleContext.Provider>
}
function seeded(c:Catalog):UserData{
  const next=seedUser();
  for(const [i,id] of ["I-2410","I-2411"].entries()){const q=inquiries.find(q=>q.id===id)!;const unit=c[tableSku].priceCents,created=Date.now()-(3-i)*3600000;
    const quote:DemoQuote={id:"Q-"+(1010+i),parent:id,projectId:"P-"+id.slice(2),name:q.project,rows:[{product:tableSku,qty:q.qty,unit}],discount:0,total:q.qty*unit,created,sent:!!i};
    next.history[id]=[{when:created,actor:q.owner,action:"draft",before:id,after:quote.id}];
    if(i){quote.outgoing=quoteReply(q,quote,q.lang,c);next.history[id].push({when:created+60000,actor:q.owner,action:"send",before:quote.id,after:quote.outgoing});}next.quotes.push(quote);
  }return next;
}
function Desk({variant,r,nav:navigate}:{variant:Variant;r:Route;nav:(n:Partial<Route>,replace?:boolean)=>void}){
  const t=useText();
  const [scenario,setScenario]=useState<Scenario|null>(null),[catalog,setCatalog]=useState<Catalog>({}),[data,setData]=useState<UserData>(seedUser),[loaded,setLoaded]=useState(false);
  const [error,setError]=useState(""),[retry,setRetry]=useState(0),[focus,setFocus]=useState<SourceFocus>(()=>history.state?.lxDeskFocus??{tab:0,anchor:""}),[toast,setToast]=useState("");
  useEffect(()=>{
    const restore=()=>setFocus(history.state?.lxDeskFocus??{tab:0,anchor:""});
    addEventListener("popstate",restore);return ()=>removeEventListener("popstate",restore);
  },[]);
  function focusSource(next:SourceFocus){
    history.replaceState({...history.state,lxDeskFocus:next},"");setFocus(next);
  }
  const [work,setWork]=useState<WorkspaceData>(blankWorkspace);
  const [dialog,setDialog]=useState<{mode:"paste"|"excel"|"new";pid?:string}|null>(null);
  const tokenKey="lx-solo-workspace-v3",tokenRef=useRef(""),dataKey="lx-records-"+(scenario?.token||"");
  const syncedData=useRef<UserData|null>(null);
  const request=useCallback(async(action:string,payload?:Record<string,unknown>,suffix="")=>{
    const resp=await fetch("/api/ui-demo?action="+action+suffix,{method:payload?"POST":"GET",cache:"no-store",headers:{"X-Prototype-Token":tokenRef.current,...(payload?{"Content-Type":"application/json"}:{})},body:payload?JSON.stringify(payload):undefined});
    if(!resp.ok){const result=await resp.json().catch(()=>({}));throw Object.assign(Error(result.error||"Request failed"),{status:resp.status})}
    return resp;
  },[]);
  const api=useCallback(async<T,>(action:string,payload?:Record<string,unknown>,suffix=""):Promise<T>=>
    (await request(action,payload,suffix)).json(),[request]);
  const quoteFile=useCallback(async(payload:Record<string,unknown>)=>(await request("quote-file",payload)).blob(),[request]);
  const {boot:loadRecords,...records}=useServerRecords(data,setData,api,scenario?.recordsVersion);
  const catalogForMail=useRef<Catalog>({});
  const mailboxRevision=useRef<string>();
  const mailVersion=(s:Scenario)=>[s.mail?.revision,s.sharedDemo?s.recordsVersion:0,JSON.stringify(s.inbox?.counts||{})].join("/");
  const refresh=useCallback(async()=>{
    const next=await api<WorkspaceData>("workspace");
    setWork(next);setData(prev=>restoreSupplierDeliveries(prev,next.supplierDeliveries,catalogForMail.current));
  },[api]);
  useEffect(()=>{let active=true;let timeout:number;let token=localStorage.getItem(tokenKey)||localStorage.getItem("lx-project-session-v2-"+variant)||"";
    async function fetchScenario(){let resp=token?await fetch("/api/ui-demo?token="+encodeURIComponent(token),{cache:"no-store"}):null;
      if(!resp||resp.status===404){resp=await fetch("/api/ui-demo",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});}
      if(!resp.ok)throw Error("Scenario unavailable");return await resp.json() as Scenario;}
    async function sync(){try{const s=await fetchScenario();if(!active)return;token=s.token;tokenRef.current=token;localStorage.setItem(tokenKey,token);setScenario(s);setError("");
      const version=mailVersion(s);
      if(mailboxRevision.current!==version){await refresh();mailboxRevision.current=version}
    }catch{if(active)setError("sync");}if(active)timeout=window.setTimeout(sync,1800);}
    async function boot(){try{const resp=await fetch("/api/ui-demo?catalog=1");if(!resp.ok)throw Error("No catalog");const raw=await resp.json() as {products:Product[];roomMaterials?:Product[]};
      const cs=Object.fromEntries([...raw.products,...(raw.roomMaterials??[])].map(p=>[p.id,p]));if(!active)return;
      const s=await fetchScenario();if(!active)return;token=s.token;tokenRef.current=token;localStorage.setItem(tokenKey,token);
      const ws=await api<WorkspaceData>("workspace");if(!active)return;
      let cached:UserData|null=null;try{cached=JSON.parse(localStorage.getItem("lx-records-"+token)||"null");}catch{}
      const initial=s.live?await loadRecords(token):cached?migrateSupplierMail(cached):seeded(cs);
      if(!active)return;
      mailboxRevision.current=mailVersion(s);
      catalogForMail.current=cs;setCatalog(cs);setData(restoreSupplierDeliveries(initial,ws.supplierDeliveries,cs));setWork(ws);setScenario(s);setLoaded(true);setError("");timeout=window.setTimeout(sync,1800);
    }catch{if(active)setError("boot");}}
    void boot();return ()=>{active=false;clearTimeout(timeout)};},[variant,retry,api,tokenKey,loadRecords,refresh]);
  useEffect(()=>{if(loaded&&scenario&&!scenario.live&&syncedData.current!==data){localStorage.setItem(dataKey,JSON.stringify(data));syncedData.current=data;}},[dataKey,data,loaded,scenario?.live]);
  useEffect(()=>{if(!loaded)return;const receive=(e:StorageEvent)=>{if(!scenario?.live&&e.key===dataKey&&e.newValue&&localStorage.getItem(dataKey)===e.newValue){try{const fresh=migrateSupplierMail(JSON.parse(e.newValue));syncedData.current=fresh;setData(fresh);}catch{}}};
    const focus=()=>{void refresh().catch(()=>{});};addEventListener("storage",receive);addEventListener("focus",focus);
    return ()=>{removeEventListener("storage",receive);removeEventListener("focus",focus);};},[dataKey,loaded,refresh,scenario?.live]);
  useEffect(()=>{if(!toast)return;const h=setTimeout(()=>setToast(""),3000);return ()=>clearTimeout(h)},[toast]);
  const oldSubjects=useMemo(()=>new Map(work.imported.filter(hasGeneratedManualSubject).map(q=>[q.id,q.subject])),[work.imported]);
  const displayData=useMemo(()=>{
    const visibleData=work.sharedRecords?withSharedRecords(data,work.sharedRecords):data;
    return oldSubjects.size?{...visibleData,quotes:visibleData.quotes.map(q=>oldSubjects.get(q.parent)===q.name?{...q,name:"Quotation"}:q)}:visibleData;
  },[data,work.sharedRecords,oldSubjects]);
  const list=(scenario?.live&&!scenario.includeSamples?work.imported:[...work.imported,...inquiries]).filter(q=>q.owner==="Alex Morgan"&&visible(q,scenario)).map(q=>{
    const projectId=work.assignments[q.id],p=work.projects.find(x=>x.id===projectId);
    return {...q,subject:oldSubjects.has(q.id)?"Quotation":q.subject,client:q.client||q.project,projectId,project:p?.name||q.project};
  });
  const linked=list.find(q=>q.id===r.id);
  const unfiled=!!linked&&!linked.projectId;
  const reviewingUnfiled=r.screen==="order"&&unfiled;
  const projectKey = scenario && "lx-workflow-project-" + scenario.token;
  const explicitPid = routeProjectId(r) || linked?.projectId;
  const workflowPid = explicitPid || (projectKey && sessionStorage.getItem(projectKey));
  const workflowProject = work.projects.find(p => p.id === workflowPid && p.name.trim());
  const resumePurchase = r.screen === "needs";
  const selectedProject = (explicitPid || resumePurchase) ? workflowProject : undefined;
  useEffect(() => {
    if (!projectKey || !workflowProject) return;
    if (explicitPid) sessionStorage.setItem(projectKey, workflowProject.id);
    else if (resumePurchase) navigate({pid: workflowProject.id}, true);
  }, [projectKey, explicitPid, workflowProject?.id, resumePurchase, navigate]);
  const project=reviewingUnfiled?{id:"",name:"",created:0}:selectedProject||work.projects.find(x=>x.id===(r.pid||work.assignments[r.id]||start.pid))||work.projects[0]||{id:scenario?.live?"":start.pid,name:scenario?.live?"":"Casa Norte",created:0};
  const current=list.find(q=>q.id===r.id&&(r.screen!=="project"||q.projectId===project.id))||list.find(q=>q.projectId===project.id)||list[0];
  async function recordSupplierInquiry(change:(latest:UserData)=>UserData) {
    if(scenario?.live){setData(change);return true}
    const commit=()=>{
      const cached=localStorage.getItem(dataKey);
      const previous=cached?migrateSupplierMail(JSON.parse(cached)):data;
      const next=change(previous);
      if(next!==previous)localStorage.setItem(dataKey,JSON.stringify(next));
      syncedData.current=next;setData(next);
      return next!==previous;
    };
    return navigator.locks?navigator.locks.request(dataKey+"-supplier-send",commit):commit();
  }
  const canChooseOptions=!!linked&&!!data.orders?.[linked.id]?.cart.length&&disposition(linked,scenario,data)!=="processing";
  const activeOrderEntry=isOrderStep(r) ? r.entry ?? (linked && r.screen!=="quotes"
    ? linked.floorPlan?"room":hasIncomingSource(linked)?"tasks":"needs" : undefined) : undefined;
  function nav(change:Partial<Route>,replace=false) {
    const next={...r,...change};
    const entry=change.entry ?? activeOrderEntry ?? orderEntry(r.screen) ?? (r.screen==="inbox"?"tasks":r.screen==="shortages"?"suppliers":undefined);
    navigate({...change,entry:isOrderStep(next)?entry:undefined,
      mail:next.screen==="order"?(change.screen?change.mail:next.mail):undefined},replace);
  }
  function openProject(id:string,screen:Screen="project",inquiry=""){
    if(screen==="room"){openRoom("setup",id);return;}
    setFocus({tab:0,anchor:""});
    const layoutOrder=list.some(q=>q.id===inquiry&&q.projectId===id&&q.floorPlan);
    const target=layoutOrder&&(screen==="project"||screen==="order")?"options":(variant==="queue"||r.screen==="tasks")&&screen==="project"&&inquiry?"order":screen;
    nav({screen:target,pid:id,id:inquiry,quote:""});
  }
  function openRoom(step:RoomStep,pid="",inquiry=""){
    nav({screen:"room",roomStep:step,pid,id:inquiry,quote:""});
  }
  function openQuote(quote:string){
    const saved=data.quotes.find(q=>q.id===quote);
    const pid=(saved&&quoteProjectId(saved,work.assignments))||project.id;
    nav({screen:"quotes",quote,pid,id:"",compose:false});
  }
  function go(screen:Screen,id?:string,source?:SourceFocus){const q=list.find(q=>q.id===id);
    if(screen==="home"&&r.screen==="home"&&!r.video)return;
    if(screen==="room"){openRoom("setup",selectedProject?.id);return;}
    if(screen==="options" && q && !q.projectId){
      const canFile=reviewingUnfiled && r.id===q.id && canChooseOptions;
      nav({screen:"order",id:q.id,pid:"",mail:canFile?q.id:undefined,entry:"tasks",quote:""});
      return;
    }
    setFocus(source||{tab:0,anchor:""});
    if(screen==="tasks"||screen==="needs"){nav({screen,pid:screen==="needs"?workflowProject?.id||"":"",id:id||"",quote:""});return;}
    if(screen==="inbox"&&!id){nav({screen,pid:"",id:"",quote:""});return;}
    if(q?.projectId&&q.floorPlan&&(screen==="review"||screen==="order")){openProject(q.projectId,"options",q.id);return;}
    if(screen==="review"||screen==="inbox"||(screen==="order"&&id&&!q?.projectId)){
      if(!q?.projectId){
        nav({screen:"order",id:id||"",pid:"",entry:"tasks",quote:""});
        if(id&&!q)void refresh().catch(e=>setToast(e.message));
      }else{
        const fromMail=["tasks","inbox","home","dashboard"].includes(r.screen);
        nav({screen:variant==="queue"||fromMail?"order":"project",id:q.id,pid:q.projectId,quote:"",entry:fromMail?"tasks":undefined});
      }
      if(source)focusSource(source);
      return;
    }
    nav({screen,id:id||"",pid:screen==="quotes"?"":q?.projectId||explicitPid||"",quote:""});}
  async function addRows(rows:CartRow[],name:string,pid=project.id,discount=0){
    const resp=await api<{id:string}>("import",{project:pid,subject:name,notes:[{name:labels.catalog[locales.indexOf(r.locale)],text:rows.map(x=>x.product+" × "+x.qty).join("\n")}],files:[]});
    if(variant==="queue"){
      const cart=consolidate(rows).map(({product,qty})=>({key:product,requested:product,product,qty}));
      setData(prev=>({...prev,orders:{...prev.orders,[resp.id]:{buyer:"restaurant",discountOverride:discount,cart}}}));
    }
    if(discount)await api("evidence",{inquiry:resp.id,key:"discount",value:discount});await refresh();openProject(pid,"project",resp.id);
  }
  function createQuote(parent:string,name:string,rows:CartRow[],discount=0,check?:CheckBatch,buyer?:Buyer,order?:OrderDraft){
    if(!check||check.project!==project.id||check.done!==check.total||!check.total||check.rows.some(x=>x.unit==null))return;
    if(!rows.length||rows.some(x=>!catalog[x.product]||!Number.isSafeInteger(x.qty)||x.qty<1))return;
    const merged=new Map<string,number>();rows.forEach(x=>merged.set(x.product,(merged.get(x.product)||0)+x.qty));
    if(merged.size!==check.rows.length||check.rows.some(x=>merged.get(x.product)!==x.qty))return;
    const lines=check.rows.map(x=>({product:x.product,qty:x.qty,unit:x.unit!})),total=quoteTotal(lines,discount);
    const previous=order?.quoteId?data.quotes.find(q=>q.id===order.quoteId&&q.parent===parent):undefined;
    const active=previous&&!previous.sent?previous:undefined;
    const id=active?.id??"Q-"+uid().slice(0,8).toUpperCase(),now=Date.now(),linked=order&&{...order,quoteId:id};
    const q:DemoQuote={id,parent,buyer,order:linked,projectId:project.id,verification:check,name,rows:lines,discount,total,created:active?.created??now,generatedAt:now,
      revisedFrom:active?.revisedFrom??(previous?.sent?previous.id:undefined)};
    const logKey=parent.startsWith("room-")?parent.slice(5):parent;
    setData(prev=>({...prev,orders:linked?{...prev.orders,[parent]:linked}:prev.orders,quotes:[q,...prev.quotes.filter(v=>v.id!==id)],
      history:{...prev.history,[logKey]:[...(prev.history[logKey]||[]),{when:now,actor:"Alex Morgan",action:"draft",before:parent,after:q.id+" · "+lines.map(l=>l.product+" × "+l.qty).join(", ")}]}}));
    nav({screen:"quotes",quote:id,pid:project.id,id:parent,compose:true});
    return q;
  }
  const inSelectedProject=linked?.projectId===project.id&&(!r.pid||selectedProject);
  const requested=reviewingUnfiled||inSelectedProject?linked:undefined;
  const legacyMail=r.screen==="tasks"&&r.mail?list.find(q=>q.id===r.mail):undefined;
  const needsProject=unfiled&&["options","verification","review","project"].includes(r.screen);
  const review=legacyMail||((r.screen==="inbox"||needsProject||(reviewingUnfiled&&r.pid))?linked:undefined);
  const choosingProject=r.screen==="order"&&!!linked&&r.mail===linked.id;
  const filingMail=choosingProject&&unfiled&&canChooseOptions?linked:undefined;
  useEffect(()=>{
    if(!loaded||r.video)return;
    if(review){
      navigate({screen:"order",id:review.id,pid:review.projectId||"",entry:"tasks",mail:undefined,quote:""},true);
    }else if(choosingProject&&linked&&(linked.projectId||!canChooseOptions)){
      navigate({screen:linked.projectId&&canChooseOptions?"options":"order",id:linked.id,pid:linked.projectId||"",entry:"tasks",mail:undefined,quote:""},true);
    }else if(r.screen==="tasks"&&r.mail){
      navigate({mail:undefined},true);
    }
  },[loaded,review,linked,choosingProject,canChooseOptions,r.screen,r.mail,r.video,navigate]);
  function closeFiling(){
    if(stepDepth()>0){history.back();return}
    nav({screen:"order",id:r.id,pid:"",entry:"tasks",quote:""},true);
  }
  function back(){
    if(stepDepth()>0){history.back();return;}
    nav(previousStep(r,!!requested?.floorPlan),true);
    setFocus({tab:0,anchor:""});
  }
  const intake=<NeedsPage key={(selectedProject?.id||"")+r.id} projectId={selectedProject?.id}
    openLakeside={!scenario?.live&&r.screen==="needs"&&r.id==="lakeside"}/>;
return <DeskContext.Provider value={{variant,locale:r.locale,screen:r.screen,moduleHome:isModuleHome(r),orderEntry:filingMail?"tasks":activeOrderEntry,current,list,catalog,scenario,data:displayData,setData,error,reload:()=>{setError("");setRetry(x=>x+1)},focus,setFocus:focusSource,go,back,createQuote,activeQuote:r.quote,openQuote,announce:setToast,workspace:work,project,openProject,openRoom,api,quoteFile,recordSupplierInquiry,refresh,intake:(mode,pid)=>setDialog({mode,pid}),addRows}}><Shell setLang={locale=>nav({locale})} videoOpen={!!r.video} openVideo={()=>navigate({video:true})}>
    {(records.error||records.conflict)&&<div className="lx-error" role="alert">{records.error||"当前修改与服务器版本冲突。"}
      {records.conflict&&<><button onClick={()=>void records.resolve(false)}>采用服务器版本</button><button onClick={()=>void records.resolve(true)}>保留我的修改</button></>}</div>}
    {!loaded?(error?null:<LoadingState className="lx-loading"/>)
      :r.screen==="home"?<Home/>
      :r.screen==="dashboard"?<Dashboard/>
      :r.screen==="shortages"?<ShortagesPage route={r.id}/>
      :review?<LoadingState className="lx-loading"/>
      :r.screen==="tasks"?<TaskList key={r.pid} initial={r.id} projectFilter={r.pid==="unassigned"?r.pid:selectedProject?.id||""}/>
      :r.screen==="order"&&r.entry==="tasks"&&r.id&&!linked?<div className="so-empty" role="status">
        <p>{t("This email is unavailable.", "这封邮件暂时无法打开。", "這封郵件暫時無法開啟。", "Este correo no está disponible.")}</p>
        <button type="button" onClick={()=>go("tasks")}>{t(...labels.tasks)}</button></div>
      :r.screen==="needs"?intake
      :(["order","options","verification"].includes(r.screen) || ((variant==="queue"||requested?.floorPlan) && r.screen==="project" && !!r.id))?
        (requested?
          (r.screen==="verification"?<SalesVerification key={r.id} q={requested}/>:r.screen==="options"||requested.floorPlan?<SalesOptions key={r.id} q={requested}/>:<SalesOrder key={r.id} q={requested}/>)
          :selectedProject&&(r.screen!=="order"||r.id)?<ProjectOverview key={selectedProject.id}/>:intake)
      :r.screen==="projects"?<ProjectsPage/>
      :r.screen==="project"||r.screen==="review"?(requested&&variant!=="queue"?<ProjectPage key={project.id}/>:selectedProject?<ProjectOverview key={selectedProject.id}/>:<ProjectsPage/>)
      :r.screen==="inbox"?<InboxPage/>
      :r.screen==="room"?<RoomStudio key={scenario?.token+"-"+(selectedProject?.id||"unassigned")+"-"+r.id}
        projectId={selectedProject?.id} phase={r.roomStep==="layout" && selectedProject?"layout":"setup"} source={requested?.floorPlan?requested:undefined}/>
      :r.screen==="suppliers"?<SupplierSummaryPage example={!scenario?.live&&(r.id==="example"||r.id==="matching")} matching={r.id==="matching"} message={r.id}/>
      :r.screen==="catalog"?<CatalogPage initialProduct={r.id}/>
      :r.screen==="logs"?<ActivityLog/>:<QuotesPage projectFilter={r.pid} compose={!!r.compose}/>}
    {filingMail&&<AssignMailDialog key={"assign-"+filingMail.id} mail={filingMail} onClose={closeFiling} onAssigned={pid=>{
      nav({screen:"options",id:filingMail.id,pid,quote:"",entry:"tasks"},true);
    }}/>}
    {dialog&&<IntakeDialog mode={dialog.mode} pid={dialog.pid} close={()=>setDialog(null)}/>}</Shell>{toast&&<div role="status" className="lx-toast">{toast}</div>}</DeskContext.Provider>
}
