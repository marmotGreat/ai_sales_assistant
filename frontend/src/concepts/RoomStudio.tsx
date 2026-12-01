import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronRight, CircleAlert, Copy, CornerDownLeft, Crosshair, FolderOpen, Frame, Grid2X2, History, Layers, Magnet, Maximize, Minimize, Minus, Plus, Redo2, RotateCw, Ruler, Save, SlidersHorizontal, Trash2, Undo2, X } from "lucide-react";
import { Board } from "../components/Planner";
import { FurnitureSymbol } from "../components/PlanSymbol";
import { furnitureBill, furnitureName, furnitureType, furnitureTypes, planPieces, seatsIn, withPlanPieces } from "../lib/diningFurniture";
import { matchStoredPlan } from "../lib/placedProducts";
import { clampPiece, empty, fitEntrance, place, roomChecks, uid, usd, type Entrance, type FloorPlan, type Piece } from "../lib/model";
import { editablePlan, drawingKey, getRoomTemplate, presetPriceLabel, readyMadeRooms, templateRoom, templateItems, upgradeStarter, type ReadyMadeRoom } from "../lib/readyMadeRooms";
import { useDesk } from "./context";
import { LoadingState } from "./LoadingState";
import { ProjectPicker, type ProjectChoice } from "./ProjectPicker";
import { RoomSteps } from "./RoomSteps";
import RoomSettings from "./RoomSettings";
import { EquipmentLibrary } from "./EquipmentLibrary";
import { productName, productUse, seatingLabel } from "../lib/productText";
import { PlacedItemList } from "./PlacedItemList";
import { carryRoomFinishes, orderFromLayout } from "./ordering";
import { MaterialChoice } from "./MaterialChoice";
import { StepBack } from "./StepBack";
import { labels, presetIndex, useText, type Inquiry, type RoomStep } from "./model";

type Plan=FloorPlan;
type HistoryState={current:Plan;past:Plan[];future:Plan[]};
function planForMode(preset?: ReadyMadeRoom): Plan {
  return {
    room: preset ? templateRoom(preset) : { width: 240, depth: 360, door: "bottom", position: 0.5 },
    items: preset ? templateItems(preset) : [],
  };
}
function phaseFor(plan: Plan): RoomStep {
  return planPieces(plan).length || getRoomTemplate(plan.room) ? "layout" : "setup";
}
function readPlan(key: string): Plan | null {
  try {
    const plan = JSON.parse(localStorage.getItem(key) || "null");
    return plan?.room?.width > 0 && plan.room.depth > 0 && Array.isArray(plan.items) ? plan : null;
  } catch { return null; }
}
function initialPlan(key: string, projectId: string, saved?: Plan, source?: Plan): Plan {
  const current = readPlan("lx-plan-v3-" + key);
  if (current) return editablePlan(saved || source ? current : upgradeStarter(current));
  if (source) return source;
  const sample = readyMadeRooms[presetIndex(projectId)];
  const legacy = readPlan("lx-plan-v2-" + key);
  if (legacy) {
    // Previous versions cached the untouched furnished example on first visit.
    const untouched = sample && getRoomTemplate(legacy.room)?.id === sample.id &&
      legacy.room.furniture === undefined && !legacy.items.length && legacy.room.door === "bottom" && legacy.room.position === 0.5;
    if (!untouched || saved) return editablePlan(legacy);
  }
  if (saved) return editablePlan({ room: saved.room, items: saved.items });
  return planForMode(sample ?? readyMadeRooms[0]);
}
export function RoomStudio({phase,source,projectId}:{phase:RoomStep;source?:Inquiry;projectId?:string}){
  const d=useDesk(),t=useText(),project=projectId?d.project.name:"";
  const storageKey = d.scenario?.token + "-" + (projectId || "unassigned") + (source ? "-" + source.id : "");
  const versions = d.data.layouts.filter(l => projectId && l.projectId === projectId);
  const [hist, setHist] = useState<HistoryState>(() => ({
    current: initialPlan(storageKey, projectId || "", versions[0], source?.floorPlan), past: [], future: [],
  }));
  const c=d.catalog, ready=Object.keys(c).length>0;
  const plan=useMemo(()=>matchStoredPlan(hist.current,c),[hist.current,c]),room=plan.room;
  const items=useMemo(()=>planPieces(plan),[plan]);
  const matched=plan.items.filter(piece=>Object.hasOwn(c,piece.product));
  const materials=useMemo(()=>furnitureBill(room.furniture??[]),[room.furniture]);
  const canQuote=items.length>0 && matched.length===plan.items.length && materials.every(row=>c[row.product]?.roomMaterial);
  const seats=seatsIn(room);
  const [sel,setSel]=useState(""),[snap,setSnap]=useState(true),[zoom,setZoom]=useState(100);
  const [measuring,setMeasuring]=useState(false);
  const measureHint=t("Select two points to measure","选择两点测量距离","選擇兩點測量距離","Marca dos puntos para medir");
  const [side,setSide]=useState<"furniture"|"library"|"layers">("furniture"),[panel,setPanel]=useState<"none"|"saved"|"save"|"project">("none"),[name,setName]=useState(project),[full,setFull]=useState(false);
  const [scale,setScale]=useState(0),[quoting,setQuoting]=useState(false),[quoteError,setQuoteError]=useState("");
  const submitting=useRef(false),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[]);
  const [entrancePreview, setEntrancePreview] = useState<Entrance | null>(null);
  const [modeRevision, setModeRevision] = useState(0);
  const createdProject=useRef<{name:string;id:string}>();
  useEffect(() => {
    setEntrancePreview(null); setFull(false); setPanel("none"); setMeasuring(false);
  }, [phase]);
  const setup = phase === "setup";
  const formId = useId();

  const preset=getRoomTemplate(room);
  const chosen=items.find(p=>p.key===sel),product=chosen?c[chosen.product]:undefined;
  const furnishing=chosen && furnitureType(chosen.product);
  const issues=useMemo(()=>ready&&!setup?roomChecks({...empty(),...plan},c):[],[plan,c,ready,setup]);
  const unitPrice=(id:string)=>room.priceSource==="pdf" ? c[id]?.priceCents??0 : d.workspace.stock[id]?.unit??c[id]?.priceCents??0;
  const nameOf=(id:string)=>{const f=furnitureType(id);return f?furnitureName(f,d.locale):c[id]?productName(c[id],d.locale):id};
  const planKey=useMemo(()=>drawingKey(plan),[plan]);
  const priorInquiry=d.workspace.imported.find(q=>q.projectId===projectId && q.floorPlan && drawingKey(q.floorPlan)===planKey) ?? source;
  const previousOrder=priorInquiry && (d.data.orders?.[priorInquiry.id] ?? d.data.quotes.find(q=>q.parent===priorInquiry.id)?.order);
  const finishes=new Map(previousOrder?.cart.filter(r=>c[r.product]?.roomMaterial).map(r=>[r.requested,r.product]));
  const finishPrice=(sku:string)=>unitPrice(finishes.get(sku)??sku);
  const furniturePrice=(id:string)=>furnitureBill([{product:id}]).reduce((n,r)=>n+r.qty*finishPrice(r.product),0);
  const furnishingTotal=materials.reduce((n,r)=>n+r.qty*finishPrice(r.product),0);
  const equipmentTotal=matched.reduce((n,p)=>n+unitPrice(p.product),0);
  const sum=furnishingTotal+equipmentTotal;
  useEffect(()=>{localStorage.setItem("lx-plan-v3-" + storageKey,JSON.stringify(plan));},[storageKey,plan]);
  const title=t(...labels.room);
  const names=[t("Small cafe","小型咖啡馆","小型咖啡館","Cafetería"),t("Diner","休闲餐厅","休閒餐廳","Restaurante"),t("Bar and grill","酒吧餐厅","酒吧餐廳","Bar y parrilla")];
  function edit(next:Plan){setHist(h=>({current:next,past:[...h.past.slice(-49),h.current],future:[]}));}
  function undo(){setHist(h=>h.past.length?{current:h.past[h.past.length-1],past:h.past.slice(0,-1),future:[h.current,...h.future]}:h);}
  function redo(){setHist(h=>h.future.length?{current:h.future[0],past:[...h.past,h.current],future:h.future.slice(1)}:h);}
  function change(key:string,values:Partial<Piece>){edit(withPlanPieces(room,items.map(p=>p.key===key?clampPiece({...p,...values},room,c):p)));}
  function add(id:string){if(!furnitureType(id)&&!c[id]?.placeable)return;const p=place(id,items,room,c);edit(withPlanPieces(room,[...items,p]));setSel(p.key);}
  function remove(){if(!chosen)return;edit(withPlanPieces(room,items.filter(p=>p.key!==sel)));setSel("");}
  function rotate(){if(chosen)change(sel,{rotation:(chosen.rotation+90)%360});}
  function duplicate(){if(!chosen)return;const p=clampPiece({...chosen,key:uid(),x:chosen.x+6,y:chosen.y+6},room,c);edit(withPlanPieces(room,[...items,p]));setSel(p.key);}
  function clearCanvas(){
    if (!items.length && !preset) return;
    edit(withPlanPieces({...room,template:undefined},[]));
    setSel("");setQuoteError("");setMeasuring(false);
  }
  function showPhase(next: RoomStep) {
    d.openRoom(next,projectId,source?.id);
  }
  async function startLayout(choice: ProjectChoice) {
    let id=choice.project;
    if (choice.newProject !== undefined) {
      if (createdProject.current?.name !== choice.newProject) {
        const result=await d.api<{id:string}>("project",{name:choice.newProject});
        createdProject.current={name:choice.newProject,id:result.id};
      }
      id=createdProject.current.id;
      await d.refresh();
    }
    if (!id || !mounted.current) return;
    const parent=id===projectId?source?.id:undefined;
    const key=d.scenario?.token+"-"+id+(parent?"-"+parent:"");
    localStorage.setItem("lx-plan-v3-"+key,JSON.stringify(plan));
    setPanel("none");
    d.openRoom("layout",id,parent);
  }
  function selectPiece(key:string) {
    if(setup)return;
    setSel(key);
  }
  function setEntrance(next: Entrance) {
    if (room.door !== next.door || room.position !== next.position) edit({ ...plan, room: { ...room, ...next } });
  }
  function applyMode(mode?: ReadyMadeRoom) {
    const next = planForMode(mode);
    const nextItems=planPieces(next);
    const sameItems = items.length === nextItems.length && items.every((p,i) => {
      const n=nextItems[i]; return p.key===n.key && p.product===n.product && p.x===n.x && p.y===n.y && p.rotation===n.rotation;
    });
    if (!sameItems || room.priceSource !== next.room.priceSource || room.template !== next.room.template || room.width !== next.room.width ||
        room.depth !== next.room.depth || room.door !== next.room.door || room.position !== next.room.position) {
      edit(next);
    }
    setEntrancePreview(null); setSel(""); setQuoteError(""); setZoom(100); setMeasuring(false);
    setSide("furniture");
    setModeRevision(revision => revision + 1);

  }
  function resize(width: number, depth: number) {
    if (width === room.width && depth === room.depth) return;
    const bounds = { ...room, width, depth, template: undefined };
    const resized = { ...bounds, ...fitEntrance(bounds, room.door, room.position) };
    edit(withPlanPieces(resized, items.map(p => clampPiece(p, resized, c))));
    setZoom(100); setSel("");
  }
  function save(){const when=Date.now(),key=d.project.id;
    d.setData(prev=>({...prev,layouts:[{name:name.trim(),projectId:key,...plan,when},...prev.layouts],history:{...prev.history,[key]:[...(prev.history[key]||[]),{when,actor:"Alex Morgan",action:"layout",before:project,after:name.trim()+" · "+items.length+" · "+usd(sum)+(materials.length?" · Demo finishes":"")}]}}));setPanel("none");d.announce(t("Layout saved","布局已保存","配置已儲存","Plano guardado"));}
  async function quote(){
    if (!canQuote || submitting.current) return;
    submitting.current=true;setQuoting(true);setQuoteError("");
    try {
      const {id}=await d.api<{id:string}>("room-order",{project:d.project.id,language:d.locale,...plan});
      await d.refresh();
      if (previousOrder && id!==priorInquiry?.id) {
        d.setData(prev=>prev.orders?.[id]||prev.quotes.some(q=>q.parent===id) ? prev : {...prev,orders:{...prev.orders,
          [id]:carryRoomFinishes(orderFromLayout(plan),previousOrder,c)}});
      }
      if (mounted.current) d.openProject(d.project.id,"options",id);
    } catch(e){if(mounted.current)setQuoteError((e as Error).message);}
    finally {submitting.current=false;if(mounted.current)setQuoting(false);}
  }
  function localIssue(msg:string){const s=msg.split(" ")[0],other=msg.match(/与 (\S+) /)?.[1];
    if(msg.includes("重叠"))return s+" / "+other+" · "+t("overlap","设备重叠","設備重疊","superposición");
    if(msg.includes("间距"))return s+" / "+other+" · "+t("gap under 18 in","间距小于 18 in","間距小於 18 in","separación inferior a 18 in");
    return s+" · "+(msg.includes("边界")?t("outside room","超出房间","超出房間","fuera del plano"):msg.includes("占用")?t("entrance obstructed","遮挡入口","阻擋入口","entrada obstruida"):t("no 36 in route found","未找到 36 in 通道","未找到 36 in 通道","sin paso de 36 in"));}
  const button=(label:string,Icon:typeof Plus,fn:()=>void,disabled=false)=><button type="button" className="lx-icon" aria-label={label} title={label} onClick={fn} disabled={disabled}><Icon size={16}/></button>;
  const checks=<div className="lx-checks"><div className="lx-small-head"><b>{t("Space checks","空间检查","空間檢查","Comprobaciones")}</b><span>{issues.length}</span></div>{issues.map((issue,i)=><button key={i} onClick={()=>{const found=items[Number(issue.split(" ")[0].slice(1))-1];if(found)setSel(found.key)}}><CircleAlert size={14}/>{localIssue(issue)}<Crosshair size={13}/></button>)}
    {!issues.length&&<small><Check size={14}/>{t("No equipment conflicts detected.","未发现设备冲突。","未發現設備衝突。","Sin conflictos en los equipos.")}</small>}</div>;
  const library = <aside className="lx-palette">
    <div className="lx-small-head"><b>{t("Tap to add","点击添加","點選新增","Añadir al plano")}</b><Layers size={16}/></div>
    <div className="lx-segment">
      <button type="button" aria-pressed={side==="furniture"} className={side==="furniture"?"on":""} onClick={()=>setSide("furniture")}>{t("Furniture","桌椅","桌椅","Mobiliario")}</button>
      <button type="button" data-room-library aria-pressed={side==="library"} className={side==="library"?"on":""} onClick={()=>setSide("library")}>{t("Equipment","设备","設備","Equipos")}</button>
      <button type="button" data-room-placed aria-pressed={side==="layers"} className={side==="layers"?"on":""} onClick={()=>setSide("layers")}>{t("Placed","已摆放","已擺放","En plano")} {items.length}</button>
    </div>
    {side==="layers" ? <PlacedItemList items={items} catalog={c} selected={sel} onSelect={setSel} unitPrice={unitPrice} furniturePrice={furniturePrice} openCatalog={()=>setSide("library")}/>
      : side==="library" ? <EquipmentLibrary catalog={c} onAdd={add}/>
      : <div className="lx-furniture-library">{[true,false].map(booths=><section key={String(booths)}>
        <h3>{booths?t("Booths","卡座区","卡座區","Bancos"):t("Tables & chairs","餐桌与椅子","餐桌與椅子","Mesas y sillas")}</h3>
        {furnitureTypes.filter(([id])=>id.startsWith("booth-")===booths).map(([id,f])=><button key={id} type="button" data-add-furniture={id} onClick={()=>add(id)}>
          <svg aria-hidden="true" viewBox={`-2 -2 ${f.widthIn+4} ${f.depthIn+4}`}><FurnitureSymbol type={f}/></svg>
          <span><b>{furnitureName(f,d.locale)}</b><small>{f.seats ? f.seats+" "+t("seats","座","座","plazas") : t("Pairs with booth seating","搭配卡座使用","搭配卡座使用","Para combinar con bancos")}</small></span><Plus size={13}/>
        </button>)}</section>)}</div>}
  </aside>;
  const saveTitle = t("Save layout", "保存布局", "儲存配置", "Guardar plano");
  const savedTitle = t("Saved layouts", "已存布局", "已存配置", "Planos guardados");
  const hasLayout = Boolean(items.length);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if ((panel === "save" || panel === "saved") && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [panel]);

  const drawing = <div className="lx-art-column">
    <div className="lx-artbar">
      <div className="lx-drawing-title"><Frame size={15}/><b>{t("Floor plan", "平面图", "平面圖", "Plano")}</b></div>
      <div>
        {!setup && <select data-room-preset aria-label={t("Room preset","选择房型","選擇房型","Modelo de sala")} value={preset?.id??""} onChange={e=>applyMode(readyMadeRooms.find(p=>p.id===e.target.value))}>
          <option value="">{t("Custom room","自定义房间","自訂房間","Sala a medida")}</option>{readyMadeRooms.map((p,i)=><option value={p.id} key={p.id}>{names[i]} · {presetPriceLabel(p,c)}</option>)}</select>}
        {!setup && preset && <button type="button" onClick={()=>applyMode(preset)}>{t("Restore preset","恢复预设","還原預設","Restaurar modelo")}</button>}
        <button type="button" data-room-undo disabled={!hist.past.length} onClick={undo}><Undo2 size={15}/>{t("Undo","撤销","復原","Deshacer")}</button>
        {button(t("Redo","重做","重做","Rehacer"), Redo2, redo, !hist.future.length)}
        {!setup && <button type="button" data-room-clear disabled={!hasLayout} onClick={clearCanvas}><Trash2 size={15}/>{t("Clear canvas","清空画布","清空畫布","Vaciar lienzo")}</button>}
        <i/>
        {button(t("Zoom out","缩小","縮小","Alejar"), Minus, () => setZoom(z => z - 25), zoom <= 50)}
        <button className="lx-zoom" title={t("Fit to view","适应画布","符合畫布","Ajustar")} onClick={() => setZoom(100)}>{zoom}%</button>
        {button(t("Zoom in","放大","放大","Acercar"), Plus, () => setZoom(z => z + 25), zoom >= 225)}
        {button(full ? t("Exit focus", "退出专注画布", "離開專注畫布", "Salir del enfoque") : t("Focus canvas","专注画布","專注畫布","Enfocar lienzo"),
          full ? Minimize : Maximize, () => setFull(!full))}
      </div>
    </div>
    <div className="lx-artboard" key={modeRevision} tabIndex={0} aria-label={title} onKeyDown={e => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (!setup && chosen && !e.defaultPrevented) {
        if (k === "r") { e.preventDefault(); rotate(); }
        else if (k === "delete" || k === "backspace") { e.preventDefault(); remove(); }
        else if (k.startsWith("arrow")) {
          e.preventDefault();
          const step = e.shiftKey ? 12 : 1;
          change(sel, { x: chosen.x + (k === "arrowleft" ? -step : k === "arrowright" ? step : 0),
            y: chosen.y + (k === "arrowup" ? -step : k === "arrowdown" ? step : 0) });
        }
      }
    }}>
      <div className="lx-sheet-space" style={{ width: Math.max(100, zoom) + "%", height: Math.max(100, zoom) + "%" }}>
        <div className="lx-sheet" style={{ width: Math.min(100, zoom) + "%", height: Math.min(100, zoom) + "%" }}>
          {ready && <Board studioCanvas c={c} room={room} items={plan.items} locale={d.locale} sel={sel} snap={snap} onSelect={selectPiece} onScaleChange={setScale}
            ruler={!setup && measuring ? {hint:measureHint,close:()=>setMeasuring(false)} : undefined}
            onMove={setup ? undefined : (key, x, y) => change(key, { x, y })}
            onEntranceChange={setEntrance} onEntrancePreview={setup ? setEntrancePreview : undefined}
            boardLabels={{ entrance: t("Entrance","入口","入口","Entrada"), plan: title,
              moveEntrance: t("Drag the entrance along the wall", "按住入口沿墙拖动", "按住入口沿牆拖動", "Arrastra la entrada a lo largo de la pared"),
              piece: t("item","编号","編號","pieza") }} />}
        </div>
      </div>
    </div>
    <div className="lx-artfoot">
      <span><Grid2X2 size={13}/>{t("6 in grid", "每小格 6 英寸", "每小格 6 英吋", "Cuadrícula de 6 pulg.")}
        {scale>0&&<span className="lx-room-ruler" data-room-ruler><i style={{width:(scale*60>120?12:60)*scale}}/>{scale*60>120?"1":"5"} ft</span>}
        {!setup && <button type="button" data-room-measure aria-pressed={measuring} title={measureHint} onClick={()=>setMeasuring(!measuring)}>
          <Ruler size={14}/>{measuring ? measureHint : t("Measure","量尺","量尺","Medir")}
        </button>}</span>
      {setup && ready && items.length > 0 && <button type="button" data-room-preview-total onClick={() => {
        const form=document.getElementById(formId);
        if(form instanceof HTMLFormElement)form.requestSubmit();
      }}>{seats} {t("seats","座位","座位","plazas")} · {matched.length} {t("catalog items","件目录设备","件目錄設備","equipos del catálogo")}<ChevronRight size={14}/></button>}
      {!setup && <button aria-pressed={snap} onClick={() => setSnap(!snap)}><Magnet size={14}/>{t("Snap","吸附","吸附","Ajuste")} {snap ? "✓" : "–"}</button>}
    </div>
  </div>;

  const inspector = <aside className="lx-inspector">
    <section className="lx-seat-summary"><h2>{t("Seats","座位数","座位數","Plazas")}</h2>
      <strong data-seat-count>{seats}</strong><small>{seats ? (room.width*room.depth/144/seats).toFixed(1)+" ft² / "+t("seat","座","座","plaza")
        : (room.width*room.depth/144).toLocaleString(d.locale)+" ft²"}</small></section>
    <div className="lx-room-total"><small>{t("Layout subtotal","布局商品小计","配置商品小計","Subtotal del plano")}</small>
      <strong data-room-total>{usd(sum)}</strong>
      {materials.length>0 && <span>{t("Furniture · demo prices","家具 · 演示价","家具 · 示範價","Mobiliario · precios de muestra")} · {usd(furnishingTotal)}</span>}
      {matched.length>0 && <span>{t("Catalog equipment","目录设备","目錄設備","Equipos del catálogo")} ({matched.length}) · {usd(equipmentTotal)}</span>}</div>
    {chosen && (product || furnishing) ? <div className="lx-props">
      <div className="lx-small-head"><b>{t("Selected equipment","选中的设备","所選設備","Equipo seleccionado")}</b><SlidersHorizontal size={15}/></div>
      <h3 data-selected-type>#{items.indexOf(chosen)+1} · {nameOf(chosen.product)}</h3>
      {furnishing ? <p>{furnishing.seats} {t("seats","座位","座位","plazas")} · {usd(furniturePrice(chosen.product))+" · "+t("Demo price","演示价","示範價","Precio de muestra")}</p>
        : <><p>{productUse(product!,d.locale)} {seatingLabel(product!,d.locale)}</p><p>{product!.sku} · {usd(unitPrice(product!.id))}</p></>}
      <div className="lx-property-grid">{(["x","y"] as const).map(k => <label key={k}>
        {k.toUpperCase()} · in<input type="number" aria-label={k.toUpperCase() + " in"} value={chosen[k]} onChange={e => change(sel, { [k]: Number(e.target.value) })}/>
      </label>)}</div>
      <p>{(furnishing??product)!.widthIn} × {(furnishing??product)!.depthIn} in · {chosen.rotation}°</p>
      {product ? <MaterialChoice product={product} lineKey={chosen.key} onCanvas onChange={id=>change(chosen.key,{product:id})}/>
      : <label className="lx-replace-model">{t("Replace model","替换型号","替換型號","Cambiar modelo")}
        <select data-room-replace value={chosen.product} onChange={e=>change(chosen.key,{product:e.target.value})}>
          {furnishing && "presetOnly" in furnishing && <option value={chosen.product}>{furnitureName(furnishing,d.locale)}</option>}
          {furnitureTypes.map(([id,f])=><option key={id} value={id}>{furnitureName(f,d.locale)}</option>)}
        </select>
      </label>}
      <div className="lx-hstack">
        {button(t("Rotate 90°","旋转 90°","旋轉 90°","Girar 90°"), RotateCw, rotate)}
        {button(t("Duplicate","复制设备","複製設備","Duplicar"), Copy, duplicate)}
        {button(t("Remove equipment","移除设备","移除設備","Quitar equipo"), Trash2, remove)}
      </div>
    </div> : chosen && <div className="lx-props"><h3>{chosen.product}</h3>
      <label className="lx-replace-model">{t("Match a catalog model","匹配商品型号","匹配商品型號","Vincular un modelo")}
        <select value="" onChange={e=>change(chosen.key,{product:e.target.value})}><option value="">{t("Select equipment","选择设备","選擇設備","Elige un equipo")}</option>
          {Object.values(c).filter(p=>p.placeable).map(p=><option key={p.id} value={p.id}>{p.sku} · {nameOf(p.id)}</option>)}</select></label>
      <button type="button" onClick={remove}>{t("Remove","移除","移除","Quitar")}</button></div>}
    {hasLayout && checks}
    {!items.length && <p className="lx-quote-hint">{t("Place furniture or equipment to create a quotation.","摆放家具或设备后即可报价。","擺放家具或設備後即可報價。","Añade muebles o equipos para cotizar.")}</p>}
    {matched.length<plan.items.length && <p className="lx-quote-hint">{t("Match the remaining models before quoting.","请在已摆放清单中核对待匹配型号。","請在已擺放清單中核對待匹配型號。","Vincula los modelos pendientes para cotizar.")}</p>}
    <button className="lx-dark" data-room-quote disabled={quoting||!canQuote} onClick={()=>void quote()}>
      {quoting?<LoadingState/>:<>{t("Next: choose options","下一步：选配材质","下一步：選配材質","Siguiente: elegir opciones")}<ArrowRight size={15}/></>}
    </button>
    {quoteError&&<p role="alert" className="lx-form-error">{quoteError}</p>}
  </aside>;

  return <div className={"lx-room" + (full ? " canvas-focus" : "")}>
    <div className="lx-room-head"><div className="lx-room-title"><h1>{title}</h1>
      {projectId&&<button className="lx-project-link" onClick={() => d.openProject(projectId)} title={project}>
        <FolderOpen size={14}/><span>{project}</span>
      </button>}</div><div className="lx-hstack">
      <button disabled={!projectId} onClick={() => setPanel("saved")}><History size={15}/>{savedTitle}</button>
      <button disabled={!projectId} onClick={() => {
        const form = document.getElementById(formId);
        if (setup && form instanceof HTMLFormElement && !form.reportValidity()) return;
        setName(project); setPanel("save");
      }}><Save size={15}/>{saveTitle}</button>
    </div></div>
    <div className="lx-room-nav">
      <RoomSteps current={setup?1:2} actions={setup?{2:()=>{const form=document.getElementById(formId);if(form instanceof HTMLFormElement)form.requestSubmit()}}:
        {1:()=>showPhase("setup"),3:canQuote&&!quoting?()=>void quote():undefined}}/>
      <StepBack room/>
    </div>
    {setup ? <div className="lx-setup-grid">
      <RoomSettings formId={formId} room={room} preview={entrancePreview} names={names}
        onMode={applyMode}
        onResize={resize} onEntrance={setEntrance} onNext={() => projectId ? showPhase("layout") : setPanel("project")} />
      {drawing}
    </div> : <div className="lx-editor-grid">
      {library}{drawing}{inspector}
    </div>}
    {panel === "project" && <ProjectPicker entry="room" onConfirm={startLayout} onClose={()=>setPanel("none")}
      confirmLabel={t("Start placing","开始布置","開始配置","Empezar a distribuir")}/>}
    {(panel === "save" || panel === "saved") && <dialog ref={dialog} className="lx-dialog lx-room-dialog"
      aria-label={panel === "save" ? saveTitle : savedTitle}
      onCancel={() => setPanel("none")} onClick={e => { if (e.target === e.currentTarget) setPanel("none"); }}>
      <div><div className="lx-section-head"><h2>{panel === "save" ? saveTitle : savedTitle}</h2>
        <button onClick={() => setPanel("none")} aria-label={t("Close","关闭","關閉","Cerrar")}><X size={16}/></button></div>
      {panel === "save" && <form onSubmit={e => { e.preventDefault(); if (name.trim()) save(); }}>
        <label>{t("Layout name","布局名称","配置名稱","Nombre del plano")}<input autoFocus required maxLength={80} value={name} onChange={e => setName(e.target.value)}/></label>
        <button className="lx-dark" disabled={!name.trim()}>{t("Save","保存","儲存","Guardar")}</button>
      </form>}
      {panel === "saved" && <div className="lx-versions">
        {!versions.length && <p>{t("Your saved layouts will appear here.","保存的布局会出现在这里。","儲存的配置會出現在這裡。","Aquí aparecerán tus planos guardados.")}</p>}
        {versions.map((l, i) => <button key={l.when + "-" + i} onClick={() => {
          const loaded=editablePlan({room:l.room,items:l.items}); edit(loaded); setSel(""); showPhase(phaseFor(loaded)); setSide("furniture"); setPanel("none");
        }}><Frame size={17}/><span><b>{l.name}</b><small>{l.room.width / 12} × {l.room.depth / 12} ft · {new Date(l.when).toLocaleString(d.locale)}</small></span><CornerDownLeft size={14}/></button>)}
      </div>}</div>
    </dialog>}
  </div>;
}
