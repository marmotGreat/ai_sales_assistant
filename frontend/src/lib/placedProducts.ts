import type { Catalog, FloorPlan, Piece, Product } from "./model";
import { furnitureType } from "./diningFurniture";

function modelKey(value: string) {
  return value.normalize("NFKC").trim().toUpperCase().replace(/[‐‑‒–—−]/g, "-");
}

export function matchStoredPlan(plan: FloorPlan, catalog: Catalog): FloorPlan {
  if (plan.items.every(piece => Object.hasOwn(catalog, piece.product))) return plan;

  const aliases = new Map<string, Set<string>>();
  for (const {id, sku} of Object.values(catalog)) {
    for (const value of [id, sku]) {
      const alias = modelKey(value);
      const ids = aliases.get(alias) ?? new Set<string>();
      ids.add(id);
      aliases.set(alias, ids);
    }
  }

  const items = plan.items.map(piece => {
    if (Object.hasOwn(catalog, piece.product)) return piece;
    const matches = aliases.get(modelKey(piece.product));
    if (!matches || matches.size !== 1) return piece;
    return { ...piece, product: Array.from(matches)[0] };
  });
  return { ...plan, items };
}

export type NumberedPiece = { key: string; number: number };

export function placedProducts(pieces: Piece[], catalog: Catalog) {
  const products = new Map<string, { product: Product; pieces: NumberedPiece[] }>();
  const furniture = new Map<string, NumberedPiece[]>();
  const unknown = new Map<string, NumberedPiece[]>();

  pieces.forEach((piece, index) => {
    const entry = { key: piece.key, number: index + 1 };
    if (Object.hasOwn(catalog, piece.product)) {
      const product = catalog[piece.product];
      const group = products.get(product.id) ?? { product, pieces: [] };
      group.pieces.push(entry);
      products.set(product.id, group);
      return;
    }
    const groups = furnitureType(piece.product) ? furniture : unknown;
    const group = groups.get(piece.product) ?? [];
    group.push(entry);
    groups.set(piece.product, group);
  });
  return { products, furniture, unknown };
}
