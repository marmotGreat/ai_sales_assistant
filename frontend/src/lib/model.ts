import { productKeywords } from "./productText";
import { furnitureType, planPieces } from "./diningFurniture";
import type { RoomTemplate } from "./readyMadeRooms";

export type Product = {
  id: string;
  sku: string;
  name: string;
  category: string;
  detail: string;
  priceCents: number;
  priceBasis: string;
  widthIn: number | null;
  depthIn: number | null;
  heightIn: number | null;
  pdfPage: number;
  printedPage: number;
  placeable: boolean;
  seats?: number | null;
};
export type CartRow = { product: string; qty: number };
export type Piece = {
  key: string;
  product: string;
  x: number;
  y: number;
  rotation: number;
};
export type Room = {
  width: number;
  depth: number;
  door: string;
  position: number;
  template?: RoomTemplate;
  priceSource?: "pdf";
  furniture?: Piece[];
};
export type Entrance = Pick<Room, "door" | "position">;
export type FloorPlan = { room: Room; items: Piece[] };
export const entranceWidth = 36; // inches
export function horizontalWall(door: string) {
  return door === "top" || door === "bottom";
}
export function wallLength(room: Room, door = room.door) {
  return horizontalWall(door) ? room.width : room.depth;
}
export function fitEntrance(room: Room, door: string, position: number): Entrance {
  const inset = Math.min(0.5, entranceWidth / 2 / wallLength(room, door));
  return { door, position: Math.max(inset, Math.min(1 - inset, position)) };
}
export type Draft = {
  mode: "plan" | "quick";
  room: Room;
  items: Piece[];
  cart: CartRow[];
  project: string;
  company: string;
  contact: string;
  shipTo: string;
  liftgate: boolean;
  limited: boolean;
  discount: number;
};
export type Stock = {
  onHand: number | null;
  eta: string | null;
  version: number;
  editor?: string;
  changed?: string;
};
export type Stocks = Record<string, Stock>;
export type Catalog = Record<string, Product>;
export type Policy = {
  discounts: number[];
  mockFreightCents: number;
  currency: string;
  defaultDiscount: number;
};
export type QuoteLine = CartRow & {
  sku: string;
  name: string;
  detail: string;
  pdfPage: number;
  listCents: number;
  netUnitCents: number;
  lineCents: number;
  onHand: number | null;
  eta: string | null;
  stockStatus: string;
};
export type Quote = {
  lines: QuoteLine[];
  subtotalCents: number;
  discountPct: number;
  discountCents: number;
  totalCents: number;
  mockFreightCents: number;
  terms: string;
};
export type SavedQuote = {
  id: string;
  name: string;
  created: string;
  draft: Draft;
  quote: Quote;
};
export type QuoteSummary = {
  id: string;
  name: string;
  created: string;
  totalCents: number;
};
export type Layout = {
  id: string;
  name: string;
  created: string;
  draft: Draft;
};
export type Page =
  | "welcome"
  | "choose"
  | "room"
  | "plan"
  | "order"
  | "options"
  | "check"
  | "quote";
export const usd = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    cents / 100,
  );
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ||
  String(Date.now()) + "-" + Math.random().toString(36).slice(2);
export const empty = (): Draft => ({
  mode: "quick",
  room: { width: 360, depth: 480, door: "bottom", position: 0.5 },
  items: [],
  cart: [],
  project: "",
  company: "",
  contact: "",
  shipTo: "",
  liftgate: false,
  limited: false,
  discount: 0,
});
export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  const response = await fetch("/api/" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: data === undefined ? {} : { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await response
    .json()
    .catch(() => ({ error: "服务暂时不可用，请检查本地后端。" }));
  if (!response.ok) throw new Error(result.error || "请求失败");
  return result as T;
}
export function mergeRows(cart: CartRow[], add: CartRow[]): CartRow[] {
  const totals = new Map<string, number>();
  for (const row of [...cart, ...add])
    totals.set(
      row.product,
      Math.min(9999, (totals.get(row.product) || 0) + row.qty),
    );
  return Array.from(totals, ([product, qty]) => ({ product, qty })).filter(
    (r) => r.qty > 0,
  );
}
export function combined(d: Pick<Draft, "cart" | "items">) {
  const totals = new Map<string, number>();
  for (const row of [
    ...d.cart,
    ...d.items.map((p) => ({ product: p.product, qty: 1 })),
  ])
    totals.set(row.product, (totals.get(row.product) || 0) + row.qty);
  return Array.from(totals, ([product, qty]) => ({ product, qty }));
}
export function amounts(d: Draft, c: Catalog) {
  return combined(d).reduce(
    (m, r) => {
      const p = c[r.product];
      if (p) {
        m.gross += p.priceCents * r.qty;
        m.net += Math.round((p.priceCents * (100 - d.discount)) / 100) * r.qty;
      }
      return m;
    },
    { gross: 0, net: 0 },
  );
}
export function stockLabel(s: Stock | undefined, qty: number) {
  const n = s?.onHand;
  if (n == null) return "库存待确认" + (s?.eta ? " · " + s.eta : "");
  if (n >= qty) return "现货 " + n;
  return (
    "现有 " +
    n +
    " · 缺 " +
    (qty - n) +
    (s?.eta ? " · " + s.eta + " 到货" : " · 到货日待确认")
  );
}
export const families: Record<string, string> = {
  "Underbar Equipment": "吧台设备",
  "Work Tables & Stands": "工作台与支架",
  "Dish & Beverage Cabinets": "餐具与饮料柜",
  "Sinks & Dish Tables": "水池与洗碗台",
  "Wall Shelves & Pot Racks": "壁架与锅架",
  "Commercial Kitchen Faucets": "商用水龙头",
  "Commercial Warmers & Proofers": "保温与醒发设备",
  "Supplies & Miscellaneous": "置物与辅助设备",
  "Parts & Accessories": "配件",
};
const searchIndex = new WeakMap<Product, string>();
function normalizeSearch(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[‐‑–—-]/g, " ").replace(/\s+/g, " ").trim();
}
const searchAliases: Record<string,string> = {
  "洗手槽":"hand sink","洗手池":"hand sink","手洗池":"hand sink","水池":"sink","层架":"货架","層架":"貨架",
  "水龍頭":"faucet","龙头":"faucet","工作檯":"工作台","reforzadas":"reforzada","mesas de trabajo":"mesa de trabajo",
};
export function findProducts(all: Product[], value: string) {
  const q = normalizeSearch(value);
  if (!q) return all.slice();
  const tokens = q.split(" ");
  const alias = Object.entries(searchAliases).reduce((text,[from,to])=>text.replaceAll(from," "+to+" "),q).trim().split(/\s+/);
  return all.filter(p => {
    let words = searchIndex.get(p);
    if (!words) {
      const text = productKeywords(p);
      words = normalizeSearch(text + " " + text.replace(/不锈钢|不鏽鋼/g, ""));
      searchIndex.set(p, words);
    }
    return tokens.every(token => words!.includes(token)) || alias.every(token => words!.includes(token));
  }).sort((a, b) => {
    const rank = (p: Product) => {
      const sku = normalizeSearch(p.sku).replaceAll(" ", ""), query = q.replaceAll(" ", "");
      return sku === query ? 0 : sku.startsWith(query) ? 1 : 2;
    };
    return rank(a) - rank(b) || a.sku.localeCompare(b.sku);
  });
}
export function extent(p: Pick<Product, "widthIn" | "depthIn">, rot: number) {
  const swap = rot % 180 !== 0;
  return {
    w: (swap ? p.depthIn : p.widthIn) || 0,
    h: (swap ? p.widthIn : p.depthIn) || 0,
  };
}
export function pieceExtent(piece: Pick<Piece, "product" | "rotation">, catalog: Catalog) {
  return extent(furnitureType(piece.product) ?? catalog[piece.product], piece.rotation);
}
export function clampPiece(piece: Piece, room: Room, catalog: Catalog): Piece {
  const { w, h } = pieceExtent(piece, catalog);
  return {
    ...piece,
    x: Math.max(0, Math.min(room.width - w, piece.x)),
    y: Math.max(0, Math.min(room.depth - h, piece.y)),
  };
}
export function hits(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  gap = 0,
) {
  return (
    a.x < b.x + b.w + gap &&
    a.x + a.w + gap > b.x &&
    a.y < b.y + b.h + gap &&
    a.y + a.h + gap > b.y
  );
}
export function place(
  product: string,
  items: Piece[],
  room: Room,
  c: Catalog,
): Piece {
  const shape = pieceExtent({product, rotation: 0}, c);
  const occupied = items.map((i) => ({
    ...i,
    ...pieceExtent(i, c),
  }));
  for (const gap of [36, 6])
    for (let y = 6; y + shape.h <= room.depth; y += 6)
      for (let x = 6; x + shape.w <= room.width; x += 6) {
        if (!occupied.some((o) => hits({ x, y, ...shape }, o, gap)))
          return { key: uid(), product, x, y, rotation: 0 };
      }
  return { key: uid(), product, x: 0, y: 0, rotation: 0 };
}
export function roomChecks(d: Draft, c: Catalog) {
  const issues: string[] = [];
  const r = d.room;
  const rects = planPieces(d).map((i, index) => ({
    ...i,
    label: "#" + (index + 1),
    ...pieceExtent(i, c),
  }));
  const horizontal = horizontalWall(r.door);
  const loc = wallLength(r) * fitEntrance(r, r.door, r.position).position;
  const door = horizontal
    ? { x: loc - 18, y: r.door === "top" ? 0 : r.depth - 36, w: 36, h: 36 }
    : { x: r.door === "left" ? 0 : r.width - 36, y: loc - 18, w: 36, h: 36 };
  for (const [i, a] of rects.entries()) {
    if (a.x + a.w > r.width + 0.001 || a.y + a.h > r.depth + 0.001)
      issues.push(a.label + " 超出房间边界");
    if (hits(a, door)) issues.push(a.label + " 占用了入口空间");
    for (const b of rects.slice(i + 1)) {
      if (hits(a, b))
        issues.push(a.label + " 与 " + b.label + " 重叠");
      else if (hits(a, b, 18) && !(a.product.startsWith("booth-") && b.product.startsWith("booth-") &&
        (a.x + a.w === b.x || b.x + b.w === a.x || a.y + a.h === b.y || b.y + b.h === a.y)))
        issues.push(
          a.label + " 与 " + b.label + " 间距不足 18 英寸",
        );
    }
  }
  if (!rects.length || rects.some((a) => hits(a, door))) return issues;
  // A 12-inch grid traces a 36-inch-wide planning aisle from the selected entrance.
  const step = 12,
    clearance = 18,
    cols = Math.ceil(r.width / step),
    rows = Math.ceil(r.depth / step);
  const grid = new Uint8Array(cols * rows);
  for (const a of rects) {
    const left = Math.max(0, Math.ceil((a.x - clearance - step / 2) / step));
    const top = Math.max(0, Math.ceil((a.y - clearance - step / 2) / step));
    const right = Math.min(
      cols - 1,
      Math.floor((a.x + a.w + clearance - step / 2) / step),
    );
    const bottom = Math.min(
      rows - 1,
      Math.floor((a.y + a.h + clearance - step / 2) / step),
    );
    for (let y = top; y <= bottom; y++)
      grid.fill(1, y * cols + left, y * cols + right + 1);
  }
  const sx = horizontal
    ? Math.min(cols - 1, Math.floor(loc / step))
    : r.door === "left"
      ? 0
      : cols - 1;
  const sy = horizontal
    ? r.door === "top"
      ? 0
      : rows - 1
    : Math.min(rows - 1, Math.floor(loc / step));
  const start = sy * cols + sx,
    queue: number[] = [];
  if (!grid[start]) {
    grid[start] = 2;
    queue.push(start);
  }
  for (let i = 0; i < queue.length; i++) {
    const key = queue[i],
      x = key % cols,
      y = Math.floor(key / cols);
    for (const n of [
      x > 0 ? key - 1 : -1,
      x + 1 < cols ? key + 1 : -1,
      y > 0 ? key - cols : -1,
      y + 1 < rows ? key + cols : -1,
    ]) {
      if (n >= 0 && grid[n] === 0) {
        grid[n] = 2;
        queue.push(n);
      }
    }
  }
  for (const a of rects) {
    const left = Math.max(0, Math.floor((a.x - clearance - step) / step)),
      top = Math.max(0, Math.floor((a.y - clearance - step) / step));
    const right = Math.min(
        cols - 1,
        Math.ceil((a.x + a.w + clearance + step) / step),
      ),
      bottom = Math.min(
        rows - 1,
        Math.ceil((a.y + a.h + clearance + step) / step),
      );
    let reachable = false;
    for (let y = top; y <= bottom && !reachable; y++)
      for (let x = left; x <= right && !reachable; x++) {
        const px = (x + 0.5) * step,
          py = (y + 0.5) * step;
        const gapX = Math.max(a.x - px, px - a.x - a.w, 0),
          gapY = Math.max(a.y - py, py - a.y - a.h, 0);
        if (
          grid[y * cols + x] === 2 &&
          Math.hypot(gapX, gapY) <= clearance + step
        )
          reachable = true;
      }
    if (!reachable) issues.push(a.label + " 从入口未找到 36 英寸通道");
  }
  return issues;
}
