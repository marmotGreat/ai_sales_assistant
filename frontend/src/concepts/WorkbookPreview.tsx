import { memo, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { FileSpreadsheet, GripHorizontal, Maximize2 } from "lucide-react";
import { useText, type DocumentSource, type Sheet, type SourceFocus } from "./model";
import { colName } from "./sources";

function sheetGrid(sheet:Sheet) {
  let width=sheet.rows.reduce((n,row)=>Math.max(n,row.length),1), height=sheet.rows.length;
  const spans=new Map<string,{cols:number;rows:number}>(), owners=new Map<string,string>();
  const column=(name:string)=>Array.from(name).reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
  for(const range of sheet.merges){
    const m=/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(range);
    if(!m)continue;
    const x=column(m[1]),y=Number(m[2]),lastX=column(m[3]),lastY=Number(m[4]);
    if(y<1||lastY<y||lastX<x||lastY>3000||lastX>=128)continue;
    const start=m[1]+y;
    width=Math.max(width,lastX+1);height=Math.max(height,lastY);
    spans.set(start,{cols:lastX-x+1,rows:lastY-y+1});
    for(let r=y;r<=lastY;r++)for(let c=x;c<=lastX;c++)if(r!==y||c!==x)owners.set(colName(c)+r,start);
  }
  return {columns:Array.from({length:width},(_,i)=>colName(i)),height,spans,owners};
}
type Grid=ReturnType<typeof sheetGrid>;

const SheetTable=memo(function SheetTable({sheet,grid,tableRef}:{sheet:Sheet;grid:Grid;tableRef:RefObject<HTMLTableElement>}){
  return <table className="lx-excel so-fit-table" ref={tableRef} aria-label={sheet.name}><thead><tr><th/>{grid.columns.map(name=><th key={name} scope="col">{name}</th>)}</tr></thead>
    <tbody>{Array.from({length:grid.height},(_,i)=><tr key={i}><th scope="row">{i+1}</th>{grid.columns.map((col,c)=>{
      const addr=col+(i+1),span=grid.spans.get(addr);
      return grid.owners.has(addr)?null:<td data-anchor={addr} colSpan={span?.cols} rowSpan={span?.rows} key={col}>{sheet.rows[i]?.[c]??""}</td>;
    })}</tr>)}</tbody></table>;
});

export function WorkbookPreview({doc,sheetIndex,focus,onSheet}:{doc:DocumentSource;sheetIndex:number;focus:SourceFocus;onSheet?:(i:number)=>void}){
  const t=useText(), sheets=doc.sheets!, sheet=sheets[sheetIndex], grid=useMemo(()=>sheetGrid(sheet),[sheet]);
  const table=useRef<HTMLTableElement>(null),port=useRef<HTMLDivElement>(null);
  const [mode,setMode]=useState<"fit"|"read">("fit"),[manualHeight,setManualHeight]=useState<number|null>(null);
  const [box,setBox]=useState({width:0,available:260,w:1,h:1});
  const drag=useRef<{start:number;height:number}|null>(null),located=useRef("");
  useLayoutEffect(()=>{
    const el=port.current!,grid=table.current!;
    function measure(){
      const viewport=window.innerHeight,footer=el.closest(".so-workflow")?.querySelector(".so-footer")?.getBoundingClientRect().height??0;
      const available=el.closest("dialog")?viewport*.82-264:
        Math.min(viewport*.68,viewport-Math.min(Math.max(0,el.getBoundingClientRect().top),viewport*.62)-footer-42);
      const next={width:el.clientWidth,available:Math.max(100,Math.floor(available)),w:Math.max(1,grid.offsetWidth),h:Math.max(1,grid.offsetHeight)};
      setBox(last=>Object.keys(next).every(k=>next[k as keyof typeof next]===last[k as keyof typeof next])?last:next);
    }
    measure();
    const observer=new ResizeObserver(measure);observer.observe(grid);observer.observe(el);
    window.addEventListener("resize",measure);
    return ()=>{observer.disconnect();window.removeEventListener("resize",measure)};
  },[sheet]);
  const fitScale=Math.min(1,Math.max(1,box.width-1)/box.w,box.available/box.h);
  const scale=mode==="fit"?fitScale:1;
  const height=mode==="fit"?Math.ceil(box.h*scale):manualHeight??Math.min(box.available,box.h+2);
  const maxHeight=Math.max(600,box.available*2);
  function fit(){setMode("fit");setManualHeight(null);port.current?.scrollTo(0,0)}
  function resize(h:number){setMode("read");setManualHeight(Math.min(maxHeight,Math.max(64,Math.round(h))))}
  useLayoutEffect(()=>{
    const {anchor}=focus;
    if(!anchor){located.current="";return;}
    if(!box.width||!/^([A-Z]+)(\d+)$/.test(anchor))return;
    const el=port.current!,address=grid.owners.get(anchor)??anchor;
    const cell=table.current?.querySelector<HTMLElement>(`[data-anchor="${address}"]`);
    if(!cell)return;
    cell.classList.add("source-highlight");
    if(located.current!==anchor&&mode==="fit"&&fitScale<.65){
      setMode("read");
    }else{
      located.current=anchor;
      const a=cell.getBoundingClientRect(),v=el.getBoundingClientRect();
      if(a.top<v.top||a.bottom>v.top+el.clientHeight)el.scrollTop+=a.top-v.top-(el.clientHeight-a.height)/2;
      if(a.left<v.left||a.right>v.left+el.clientWidth)el.scrollLeft+=a.left-v.left-(el.clientWidth-a.width)/2;
    }
    return ()=>cell.classList.remove("source-highlight");
  },[focus,grid,mode,fitScale,box.width]);

  return <div className="lx-sheet-view so-workbook">
    <div className="so-workbook-head"><div className="lx-filename"><FileSpreadsheet size={15}/>{doc.name}</div>
      <div className="so-sheet-zoom"><button type="button" data-sheet-fit aria-pressed={mode==="fit"} onClick={fit}><Maximize2 size={13}/>{t("Fit sheet","整页","整頁","Hoja completa")}</button><button type="button" data-sheet-read aria-pressed={mode==="read"} onClick={()=>setMode("read")}>100%</button></div></div>
    <div className="so-sheet-tools"><div className="lx-sheet-select">{sheets.map((s,i)=><button key={i} type="button" aria-pressed={sheetIndex===i} onClick={()=>onSheet?.(i)}>{s.name}</button>)}</div>
      <small>{grid.height} {t("rows","行","列","filas")} × {grid.columns.length} {t("columns","列","欄","columnas")}</small></div>
    <div ref={port} className="so-sheet-port" data-sheet-mode={mode} role="region" aria-label={sheet.name} tabIndex={0} style={{height,overflow:mode==="fit"?"hidden":"auto"}}>
      <div className="so-sheet-size" style={{width:Math.ceil(box.w*scale),height:Math.ceil(box.h*scale)}}>
        <div className="so-sheet-paper" style={{transform:`scale(${scale})`}}><SheetTable sheet={sheet} grid={grid} tableRef={table}/></div>
      </div>
    </div>
    <div className="so-sheet-grip" role="separator" tabIndex={0} aria-orientation="horizontal" aria-valuemin={Math.min(64,height)} aria-valuemax={maxHeight} aria-valuenow={height}
      aria-label={t("Resize visible rows","拖动调整可见行数","拖曳調整可見列數","Ajustar filas visibles")} title={t("Drag to resize, double-click to fit","拖动调整可见行数，双击恢复整页","拖曳調整可見列數，按兩下恢復整頁","Arrastra para ajustar, doble clic para ver la hoja completa")}
      onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={start:e.clientY,height:port.current!.clientHeight}}}
      onPointerMove={e=>{if(drag.current&&Math.abs(e.clientY-drag.current.start)>2)resize(drag.current.height+e.clientY-drag.current.start)}}
      onPointerUp={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}} onDoubleClick={fit}
      onKeyDown={e=>{if(e.key==="Home"){e.preventDefault();fit()}else if(["ArrowUp","ArrowDown","End"].includes(e.key)){e.preventDefault();resize(e.key==="End"?maxHeight:height+(e.key==="ArrowUp"?-32:32))}}}>
      <GripHorizontal size={16}/><span>{t("Drag to resize preview","拖动调整可见行数","拖曳調整可見列數","Arrastra para ajustar las filas")}</span></div>
  </div>;
}
