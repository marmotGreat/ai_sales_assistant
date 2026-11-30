import library from "../../../shared/dining-furniture.json";
import type { Locale } from "../concepts/model";
import type { FloorPlan, Piece, Room } from "./model";

export type DiningFurniture = (typeof library)[keyof typeof library];
const byId: ReadonlyMap<string, DiningFurniture> = new Map(Object.entries(library));
const language = { en: 0, "zh-CN": 1, "zh-TW": 2, es: 3 };
export const furnitureTypes = Object.entries(library);
export const furnitureType = (id: string) => byId.get(id);
export const furnitureName = (type: DiningFurniture, locale: Locale) => type.names[language[locale]];
export function seatsIn(room: Room) {
  return (room.furniture ?? []).reduce((sum, piece) => sum + (furnitureType(piece.product)?.seats ?? 0), 0);
}
export function planPieces({room, items}: FloorPlan) {
  return [...(room.furniture ?? []), ...items];
}
export function withPlanPieces(room: Room, pieces: Piece[]): FloorPlan {
  const furniture: Piece[] = [], items: Piece[] = [];
  for (const piece of pieces) (furnitureType(piece.product) ? furniture : items).push(piece);
  return {room: {...room, furniture}, items};
}
