import type { DiningFurniture } from "../lib/diningFurniture";
import type { Product } from "../lib/model";

export function equipmentKind(p: Product) {
  if (/sink|ice bin/i.test(p.name) && !/cover|faucet|part/i.test(p.name)) return "basin";
  if (/shel[fv]|rack|liquor display/i.test(p.name)) return "shelf";
  if (/warmer|proofing|range/i.test(p.name)) return "heat";
  if (/table|stand/i.test(p.name)) return "table";
  return "cabinet";
}

export function EquipmentSymbol({product, grid}: {product: Product; grid?: string}) {
  const w = product.widthIn!, h = product.depthIn!, kind = equipmentKind(product);
  if (grid && product.sku.startsWith("MET-WTHB-")) return <g data-backsplash="" stroke="#785936" strokeWidth={.85}>
    <rect width={w} height={h} rx={.8} fill="#efdfbe"/>
    <rect width={w} height={h} fill={`url(#${grid})`} stroke="none"/>
    <path d={`M0 0H${w}V2.5H0Z`} fill="#94663b" stroke="none"/>
    <path d={`M2 ${h-1.6}H${w-2}`} stroke="#af946c"/>
  </g>;
  const count = Number(product.name.match(/(\d)-Compartment/i)?.[1]) || 1;
  const fill = {basin:"#d8e8e7", shelf:"#e6ebe0", heat:"#eadfcf", table:"#e1e6e1", cabinet:"#e0e4e8"}[kind];
  return <g stroke="#596862" strokeWidth={1.1} fill="none">
    <rect width={w} height={h} rx={1.7} fill={fill}/>
    {kind === "basin" && Array.from({length:count}, (_, i) => <g key={i}>
      <rect x={(i + .13)*w/count} y={h*.15} width={w*.74/count} height={h*.7} rx={2}/>
      <circle cx={(i+.5)*w/count} cy={h*.67} r={Math.min(1.4, w/12)}/></g>)}
    {kind === "shelf" && [.22,.41,.6,.79].map(x => <path key={x} d={`M${w*x} 2 V${h-2}`}/>)}
    {kind === "table" && <path d={`M2 3 H${w-2} M2 ${h-3} H${w-2}`}/>}
    {kind === "heat" && [.28,.72].map(x => <circle key={x} cx={w*x} cy={h/2} r={Math.min(w*.15,h*.27)}/>)}
    {kind === "cabinet" && <path d={`M${w/2} 1 V${h-1} M2 ${h-3} H${w-2}`}/>}
  </g>;
}

function Banquette({length, color}: {length: number; color: string}) {
  return <g>
    <rect width={length} height={24} rx={2} fill={color} stroke="#514d43" strokeWidth={.7}/>
    <rect width={length} height={4} rx={1} fill="#333c35" opacity={.65}/>
    {[12,24,36].map(x=><path key={x} d={`M${x} 5V22`} stroke="#fffaf0" strokeWidth={.7} opacity={.38}/>)}
  </g>;
}
function BayChair({x,y,turn=0}: {x:number; y:number; turn?:number}) {
  return <g transform={`translate(${x} ${y}) rotate(${turn} 9 9)`}>
    <rect width={18} height={18} rx={4} fill="#c5a880" stroke="#705c44" strokeWidth={1}/>
    <path d="M2 14Q9 17 16 14" fill="none" stroke="#806a50" strokeWidth={1.4}/>
  </g>;
}
export function FurnitureSymbol({type, grain}: {type: DiningFurniture; grain?:string}) {
  const {shape, widthIn:w, depthIn:h, seats} = type;
  const timber = {fill:grain ? `url(#${grain})` : "var(--plan-wood, #eddbb1)", stroke:"var(--plan-edge, #ae8239)", strokeWidth:1.3};
  const cushion = "#364f40", back = "#223c2f", chair = "var(--plan-chair, #484b46)";
  if (shape === "window-bay" || shape === "side-bay") {
    const window = shape === "window-bay";
    return <g>
      <g transform="translate(0 48) rotate(-90)"><Banquette length={48} color={window ? "#78896c" : "#a3a199"}/></g>
      <rect x={27} y={window ? 9 : 0} width={30} height={window ? 30 : 48} rx={2} {...timber}/>
      {(window ? [15] : [3,27]).map(y=><BayChair key={y} x={60} y={y} turn={-90}/>)}
    </g>;
  }
  if (shape === "long-bay") {
    const color = "LX-BS-COG" in type.materials ? "#b3805f" : "#a3a199";
    return <g>
      {[0,48].map(x=><g key={x} transform={`translate(${x} 0)`}><Banquette length={48} color={color}/></g>)}
      <rect x={24} y={26} width={48} height={30} rx={2} {...timber}/>
      <BayChair x={27} y={60}/><BayChair x={51} y={60}/>
    </g>;
  }
  if (shape === "booth") return <g>
    <rect width={w} height={h} rx={1.5} fill={cushion}/>
    <rect x={seats === 4 ? w/2-3 : 0} width={6} height={h} fill={back}/></g>;
  if (shape === "booth-table") return <rect x={.7} y={.7} width={w-1.4} height={h-1.4} rx={1.6} {...timber}/>;
  if (shape === "chair") return <g><rect width={w} height={h} rx={3} fill={chair}/>
    <path d={`M2 3 H${w-2}`} stroke="#777e74" strokeWidth={2}/></g>;
  if (shape === "round") return <g fill={`var(--plan-stool, ${chair})`}>
    <circle cx={w/2} cy={7} r={7}/><circle cx={7} cy={h-8} r={7}/><circle cx={w-7} cy={h-8} r={7}/>
    <circle cx={w/2} cy={h*.57} r={15} {...timber}/></g>;
  const centres = seats === 2 ? [w/2] : [w*.25, w*.75];
  return <g>
    {centres.map(x => <g key={x} fill={shape === "bar" ? `var(--plan-stool, ${chair})` : chair}>{[8,h-8].map(y => shape === "bar"
      ? <circle key={y} cx={x} cy={y} r={7.5}/>
      : <rect key={y} x={x-7.7} y={y-7.7} width={15.4} height={15.4} rx={2.2}/>)}</g>)}
    <rect x={.65} y={(h-30)/2} width={w-1.3} height={30} rx={1.6} {...timber}/>
  </g>;
}
