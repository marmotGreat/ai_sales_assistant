import type { DiningFurniture } from "../lib/diningFurniture";
import type { Product } from "../lib/model";

export function equipmentKind(p: Product) {
  if (/sink|ice bin/i.test(p.name) && !/cover|faucet|part/i.test(p.name)) return "basin";
  if (/shel[fv]|rack|liquor display/i.test(p.name)) return "shelf";
  if (/warmer|proofing|range/i.test(p.name)) return "heat";
  if (/table|stand/i.test(p.name)) return "table";
  return "cabinet";
}

export function EquipmentSymbol({product}: {product: Product}) {
  const w = product.widthIn!, h = product.depthIn!, kind = equipmentKind(product);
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

export function FurnitureSymbol({type}: {type: DiningFurniture}) {
  const {shape, widthIn:w, depthIn:h, seats} = type;
  const timber = {fill:"#eddbb1", stroke:"#ae8239", strokeWidth:1.6};
  const cushion = "#364f40", back = "#223c2f", chair = "#484b46";
  if (shape === "booth") return <g>
    <rect width={w} height={h} rx={1.5} fill={cushion}/>
    <rect x={seats === 4 ? w/2-3 : 0} width={6} height={h} fill={back}/></g>;
  if (shape === "booth-table") return <rect x={.7} y={.7} width={w-1.4} height={h-1.4} rx={1.6} {...timber}/>;
  if (shape === "chair") return <g><rect width={w} height={h} rx={3} fill={chair}/>
    <path d={`M2 3 H${w-2}`} stroke="#777e74" strokeWidth={2}/></g>;
  if (shape === "round") return <g fill={chair}>
    <circle cx={w/2} cy={7} r={7}/><circle cx={7} cy={h-8} r={7}/><circle cx={w-7} cy={h-8} r={7}/>
    <circle cx={w/2} cy={h*.57} r={15} {...timber}/></g>;
  const centres = seats === 2 ? [w/2] : [w*.25, w*.75];
  return <g>
    {centres.map(x => <g key={x} fill={chair}>{[8,h-8].map(y => shape === "bar"
      ? <circle key={y} cx={x} cy={y} r={7.5}/>
      : <rect key={y} x={x-7.7} y={y-7.7} width={15.4} height={15.4} rx={2.2}/>)}</g>)}
    <rect x={.7} y={17} width={w-1.4} height={h-34} rx={1.6} {...timber}/>
  </g>;
}
