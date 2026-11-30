import definitions from "../../../shared/room-presets.json";
import type { FloorPlan, Piece, Room } from "./model";
import { furnitureType } from "./diningFurniture";

export type RoomTemplate = keyof typeof definitions;
export const readyMadeRooms = (Object.keys(definitions) as RoomTemplate[]).map(id => ({ id, ...definitions[id] }));
export type ReadyMadeRoom = (typeof readyMadeRooms)[number];

export function getRoomTemplate(room: Pick<Room, "template" | "width" | "depth">) {
  return readyMadeRooms.find(p => p.id === room.template && p.widthFt * 12 === room.width && p.depthFt * 12 === room.depth);
}

export function templateRoom(preset: ReadyMadeRoom): Room {
  return { template: preset.id, width: preset.widthFt * 12, depth: preset.depthFt * 12,
    door: "bottom", position: 0.5, priceSource: "pdf", furniture: templateFurniture(preset) };
}

export function templateFurniture(preset: ReadyMadeRoom): Piece[] {
  const pieces: Piece[] = [];
  const put = (product: string, x: number, y: number, rotation = 0) => {
    pieces.push({product, x, y, rotation, key: preset.id + "-dining-" + (pieces.length + 1)});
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
  for (const item of preset.barSeating) put(item.product, item.x, item.y);
  return pieces;
}

export function templateItems(preset: ReadyMadeRoom): Piece[] {
  return preset.items.map((item, i) => ({ ...item, key: "preset-" + preset.id + "-" + (i + 1), rotation: 0 }));
}

// Older editable templates only stored a background drawing. Keep any equipment the user placed.
export function editablePlan<T extends FloorPlan>(plan: T): T {
  const preset = getRoomTemplate(plan.room);
  if (!preset || plan.room.priceSource === "pdf") return plan;
  return { ...plan, room: { ...plan.room, priceSource: "pdf" } };
}
