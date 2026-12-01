import definitions from "../../../shared/room-presets.json";
import { usd, type Catalog, type FloorPlan, type Piece, type Room } from "./model";
import { furnitureBill, furnitureType } from "./diningFurniture";

export type RoomTemplate = keyof typeof definitions;
type Placement = Pick<Piece, "product" | "x" | "y"> & {rotation?: number};
export type ReadyMadeRoom = {
  id: RoomTemplate; name: string; widthFt: number; depthFt: number;
  furniture: Placement[]; items: Placement[];
};
export const readyMadeRooms: ReadyMadeRoom[] = (Object.keys(definitions) as RoomTemplate[]).map(id => ({id, ...definitions[id]}));

export function getRoomTemplate(room: Pick<Room, "template" | "width" | "depth">) {
  return readyMadeRooms.find(p => p.id === room.template && p.widthFt * 12 === room.width && p.depthFt * 12 === room.depth);
}

export function templateRoom(preset: ReadyMadeRoom): Room {
  return { template: preset.id, width: preset.widthFt * 12, depth: preset.depthFt * 12,
    door: "bottom", position: 0.5, priceSource: "pdf", furniture: templateFurniture(preset) };
}

export function templateFurniture(preset: ReadyMadeRoom): Piece[] {
  return preset.furniture.map((item, i) => ({rotation: 0, ...item, key: preset.id + "-dining-" + (i + 1)}));
}

// Reconstruct the former seating layout when reading drawings that stored only the template ID.
const previousSeating = {
  cafe: {boothTables:3, tableColumns:[53,137], tableRows:[90,192]},
  diner: {boothTables:4, tableColumns:[30,114,198,282], tableRows:[90,192,294]},
  grill: {boothTables:6, tableColumns:[48,132,216,300,384], tableRows:[90,192,294,396]},
};
function previousFurniture(id: RoomTemplate): Piece[] {
  const preset = previousSeating[id];
  const pieces: Piece[] = [];
  const put = (product: string, x: number, y: number, rotation = 0) => {
    pieces.push({product, x, y, rotation, key: id + "-dining-" + (pieces.length + 1)});
  };
  let x = 0;
  for (let i = 0; i <= preset.boothTables; i++) {
    const end = i === preset.boothTables;
    const booth = i === 0 || end ? "booth-single" : "booth-double";
    put(booth, x, 0, i === 0 ? 180 : 0);
    x += furnitureType(booth)!.widthIn;
    if (!end) {
      put("booth-table", x, 0);
      x += furnitureType("booth-table")!.widthIn;
    }
  }
  for (const y of preset.tableRows) for (const left of preset.tableColumns) put("table-four", left, y);
  if (id === "grill") {
    put("bar-round", 6, 483);
    put("bar-round", 90, 483);
    put("bar-four", 168, 480);
  }
  return pieces;
}

export function templateItems(preset: ReadyMadeRoom): Piece[] {
  return preset.items.map((item, i) => ({rotation: 0, ...item, key: "preset-" + preset.id + "-" + (i + 1)}));
}

export function presetSubtotal(preset: ReadyMadeRoom, catalog: Catalog): number | null {
  const rows = [...furnitureBill(templateFurniture(preset)), ...preset.items.map(p => ({product:p.product, qty:1}))];
  if (rows.some(row => !catalog[row.product])) return null;
  return rows.reduce((sum, row) => sum + catalog[row.product].priceCents * row.qty, 0);
}

export function presetPriceLabel(preset: ReadyMadeRoom, catalog: Catalog) {
  const cents=presetSubtotal(preset,catalog);
  return cents===null ? "—" : usd(cents);
}

// Compare the same placement fields the room-order API uses for its order identity.
export function drawingKey({room,items}:FloorPlan) {
  const placements=(pieces:Piece[])=>pieces.map(p=>[p.key,p.product,p.x,p.y,p.rotation]);
  return JSON.stringify([room.width,room.depth,room.door,room.position,room.template,room.priceSource,
    placements(room.furniture??[]),placements(items)]);
}

// The previous release cached the starter equipment on selection. Only upgrade an exact, unsaved starter.
const formerEquipment: Record<RoomTemplate,string> = {
  cafe: "MET-BEV-3036@12,12 MET-UBIB-1824@96,12 MET-UBS-118@168,12 MET-WTH-2430@48,132 MET-WTH-2430@144,132 MET-GS1836-4@12,252",
  diner: "MET-SE-18183N@12,12 MET-SDT-30L@120,12 MET-CDT-24L@204,12 MET-CTD-3036@288,12 MET-WTH-2430@60,150 MET-WTH-2430@156,150 MET-WTPS-3048L@252,150 MET-GS1836-4@12,312 MET-GS1836-4@120,312 LIT-AEDW-1@276,312",
  grill: "MET-LQD-12@12,12 MET-UBIB-247-CP@96,12 MET-UBBS-1824@186,12 MET-UBS-227@276,12 MET-BEV-3036@378,12 MET-WTHB-3024@36,168 MET-WTH-2430@144,168 MET-WTH-2430@252,168 LIT-AEDW-1@366,168 MET-SE-18183N@12,324 MET-SDT-30L@144,324 MET-CTD-3036@258,324 MET-KRA42@12,474 MET-GS1836-4@126,474 MET-GS1836-4@360,474",
};
export function upgradeStarter(plan: FloorPlan): FloorPlan {
  const preset=getRoomTemplate(plan.room);
  if (!preset || plan.room.door !== "bottom" || plan.room.position !== .5) return plan;
  if (plan.room.furniture) {
    if (plan.room.priceSource !== "pdf") return plan;
    const oldItems = preset.id === "grill" ? [
      {product:"MET-UBS-118",x:2,y:66,rotation:0,key:"preset-grill-1"},
      {product:"MET-WT-2448",x:234,y:480,rotation:0,key:"preset-grill-2"},
    ] : [];
    const oldPlan = {room: {...plan.room, furniture: previousFurniture(preset.id)}, items: oldItems};
    if (drawingKey(plan) !== drawingKey(oldPlan)) return plan;
  } else {
    const original = plan.items.every((p,i)=>p.key==="preset-"+preset.id+"-"+(i+1) && p.rotation===0) &&
      plan.items.map(p=>p.product+"@"+p.x+","+p.y).join(" ")===formerEquipment[preset.id];
    if (!original) return plan;
  }
  return {room: templateRoom(preset), items: templateItems(preset)};
}

// Older editable templates only stored a background drawing. Keep any equipment the user placed.
export function editablePlan<T extends FloorPlan>(plan: T): T {
  const preset = getRoomTemplate(plan.room);
  if (!preset || plan.room.priceSource === "pdf") return plan;
  return { ...plan, room: { ...plan.room, priceSource: "pdf",
    furniture: plan.room.furniture ?? (plan.items.length ? [] : previousFurniture(preset.id)) } };
}
