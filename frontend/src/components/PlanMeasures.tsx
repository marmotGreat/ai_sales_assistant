import {useState, type PointerEvent} from "react";
import type {Room} from "../lib/model";

type Point = {x: number; y: number};
type Segment = {start: Point; end: Point};

export function DimensionLine({start,end,size}: Segment & {size:number}) {
  const distance=Math.hypot(end.x-start.x,end.y-start.y);
  if (!distance) return null;
  const label=Number(distance.toFixed(1))+"″";
  return <g className="plan-dimension" pointerEvents="none" data-distance-in={Number(distance.toFixed(1))}>
    <line x1={start.x} y1={start.y} x2={end.x} y2={end.y}/>
    {[start,end].map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={size*.2}/>)}
    <text x={(start.x+end.x)/2} y={(start.y+end.y)/2} textAnchor="middle" dominantBaseline="central"
      fontSize={size}>{label}</text>
  </g>;
}

export function PlanRuler({room,snap,hint,onClose}: {room: Room; snap:boolean; hint:string; onClose:()=>void}) {
  const [start,setStart]=useState<Point|null>(null);
  const [end,setEnd]=useState<Point|null>(null);
  const [cursor,setCursor]=useState<Point>({x:0,y:0});
  const size=Math.max(room.width,room.depth)*.022;
  const constrain=(p:Point)=>{
    const step=snap?6:1;
    return {x:Math.max(0,Math.min(room.width,Math.round(p.x/step)*step)),
      y:Math.max(0,Math.min(room.depth,Math.round(p.y/step)*step))};
  };
  function at(event:PointerEvent<SVGRectElement>) {
    const matrix=event.currentTarget.ownerSVGElement?.getScreenCTM();
    return matrix ? constrain(new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse())) : cursor;
  }
  function mark(p:Point) {
    setCursor(p);
    if (start && !end) setEnd(p);
    else {setStart(p);setEnd(null);}
  }
  return <g data-plan-measure="">
    <rect width={room.width} height={room.depth} fill="transparent" style={{cursor:"crosshair"}}
      tabIndex={0} role="button" aria-label={hint}
      onPointerMove={e=>setCursor(at(e))}
      onPointerDown={e=>{if(e.button===0){e.preventDefault();e.currentTarget.focus({preventScroll:true});mark(at(e));}}}
      onKeyDown={e=>{
        if (e.key==="Escape") {e.stopPropagation();onClose();return;}
        if (e.key==="Enter" || e.key===" ") {e.preventDefault();e.stopPropagation();mark(cursor);return;}
        const delta=snap ? 6 : 1;
        const steps:Record<string,Point>={ArrowRight:{x:delta,y:0},ArrowLeft:{x:-delta,y:0},ArrowUp:{x:0,y:-delta},ArrowDown:{x:0,y:delta}};
        const step=steps[e.key];
        if (step) {e.preventDefault();e.stopPropagation();setCursor(constrain({x:cursor.x+step.x,y:cursor.y+step.y}));}
      }}><title>{hint}</title></rect>
    {start && <DimensionLine start={start} end={end ?? cursor} size={size}/>}
    {!end && <circle cx={cursor.x} cy={cursor.y} r={size*.32} fill="none" stroke="#26645e" pointerEvents="none"/>}
  </g>;
}
