import library from "../../../shared/dining-furniture.json";
import type { Locale } from "../concepts/model";
import type { CartRow, FloorPlan, Piece, Room } from "./model";

export type DiningFurniture = (typeof library)[keyof typeof library];
const byId: ReadonlyMap<string, DiningFurniture> = new Map(Object.entries(library));
const language = { en: 0, "zh-CN": 1, "zh-TW": 2, es: 3 };
export const furnitureTypes = Object.entries(library).filter(([, type]) => !("presetOnly" in type));
export const furnitureType = (id: string) => byId.get(id);
export const furnitureName = (type: DiningFurniture, locale: Locale) => type.names[language[locale]];
export function seatsIn(room: Room) {
  return (room.furniture ?? []).reduce((sum, piece) => sum + (furnitureType(piece.product)?.seats ?? 0), 0);
}
export function furnitureBill(pieces: Pick<Piece, "product">[]): CartRow[] {
  const counts = new Map<string, number>();
  for (const piece of pieces) {
    for (const [sku, qty] of Object.entries(furnitureType(piece.product)?.materials ?? {})) {
      counts.set(sku, (counts.get(sku) ?? 0) + qty);
    }
  }
  return Array.from(counts, ([product, qty]) => ({product, qty}));
}

export function planPieces({room, items}: FloorPlan) {
  return [...(room.furniture ?? []), ...items];
}
export function withPlanPieces(room: Room, pieces: Piece[]): FloorPlan {
  const furniture: Piece[] = [], items: Piece[] = [];
  for (const piece of pieces) (furnitureType(piece.product) ? furniture : items).push(piece);
  return {room: {...room, furniture}, items};
}
