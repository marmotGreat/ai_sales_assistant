import { useId, useRef, useState } from "react";
import {
  Catalog,
  amounts,
  clampPiece,
  Draft,
  type Entrance,
  entranceWidth,
  families,
  fitEntrance,
  findProducts,
  Piece,
  pieceExtent,
  place,
  Product,
  Policy,
  Room,
  roomChecks,
  usd,
  wallLength,
  worktableClearance,
} from "../lib/model";
import { Discount } from "./Order";
import { ChoiceGroup } from "./Fields";
import {
  getRoomTemplate,
  readyMadeRooms,
  templateItems,
  templateRoom,
  type ReadyMadeRoom,
} from "../lib/readyMadeRooms";
import { productName, productUse, seatingLabel } from "../lib/productText";
import RoomOutline from "./RoomOutline";
import { furnitureName, furnitureType, furnitureTypes, planPieces, seatsIn, withPlanPieces } from "../lib/diningFurniture";
import { matchStoredPlan, placedProducts } from "../lib/placedProducts";
import { FurnitureSymbol, EquipmentSymbol, equipmentKind } from "./PlanSymbol";
import { DimensionLine, PlanRuler } from "./PlanMeasures";
import type { Locale } from "../concepts/model";

function drawingKind(category: string) {
  if (category === "Sinks & Dish Tables" || category === "Underbar Equipment")
    return "basin";
  if (category === "Work Tables & Stands") return "table";
  if (category.includes("Shelves") || category.includes("Miscellaneous"))
    return "shelf";
  return "cabinet";
}

export function automatic(room: Room, c: Catalog): Piece[] {
  const ids = ["MET-WTH-2430", "MET-UBS-118", "MET-GS1836-4"].filter(
    (k) => c[k]?.placeable,
  );
  const items: Piece[] = [];
  const count = Math.max(
    3,
    Math.min(14, Math.floor((room.width * room.depth) / 15000)),
  );
  for (let i = 0; i < count && ids.length; i++)
    items.push(place(ids[i % ids.length], items, room, c));
  return items;
}
type BoardProps = {
  room: Room;
  items: Piece[];
  c: Catalog;
  sel?: string;
  onSelect?: (s: string) => void;
  onMove?: (k: string, x: number, y: number) => void;
  onEntranceChange?: (next: Entrance) => void;
  onEntrancePreview?: (next: Entrance | null) => void;
  onScaleChange?: (pixelsPerInch: number) => void;
  snap?: boolean;
  studioCanvas?: boolean;
  ruler?: {hint:string;close:()=>void};
  locale?: Locale;
  boardLabels?: { entrance:string; moveEntrance:string; plan:string; piece:string };
};
export function Board({
  room: r,
  items,
  c,
  sel,
  onSelect,
  onMove,
  onEntranceChange,
  onEntrancePreview,
  onScaleChange,
  snap,
  studioCanvas = false,
  ruler,
  locale = "zh-CN",
  boardLabels,
}: BoardProps) {
  const svg = useRef<SVGSVGElement>(null);
  const pieces = planPieces({room:r, items});
  const drag = useRef<{
    key: string;
    ox: number;
    oy: number;
    sx: number;
    sy: number;
  } | null>(null);
  const [ghost, setGhost] = useState<{
    key: string;
    x: number;
    y: number;
  } | null>(null);
  const gridId = "floor-grid-" + useId().replace(/:/g, "");
  function point(e: React.PointerEvent) {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
  }
  const editable = Boolean(onMove || onEntranceChange);
  const margin = Math.max(r.width, r.depth) * 0.058;
  const table = studioCanvas && !ruler && pieces.find(p=>c[p.product]?.sku.startsWith("MET-WTHB-") &&
    (sel ? p.key===sel : r.template && p.key.startsWith("preset-")));
  const clearance = table && worktableClearance(ghost?.key===table.key ? {...table,...ghost} : table,pieces,r,c);
  return (
    <svg
      ref={svg}
      viewBox={[-margin, -margin, r.width + margin * 2, r.depth + margin * 2].join(" ")}
      preserveAspectRatio="xMidYMid meet"
      role={editable ? "group" : "img"}
      aria-label={boardLabels?.plan ?? "按英寸比例绘制的设备平面图"}
      className="board"
      data-studio-grid={studioCanvas ? 6 : undefined}
      data-room-theme={studioCanvas ? r.template : undefined}
      style={{ touchAction: editable ? "none" : "auto" }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const a = drag.current,
          p = point(e);
        const source = pieces.find((i) => i.key === a.key);
        if (!source) return;
        const step = snap ? 6 : 1;
        const n = clampPiece(
          {
            ...source,
            x: Math.round((a.ox + p.x - a.sx) / step) * step,
            y: Math.round((a.oy + p.y - a.sy) / step) * step,
          },
          r,
          c,
        );
        setGhost({ key: a.key, x: n.x, y: n.y });
      }}
      onPointerUp={() => {
        if (drag.current && ghost) onMove?.(ghost.key, ghost.x, ghost.y);
        drag.current = null;
        setGhost(null);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setGhost(null);
      }}
    >
      <defs>
        <pattern
          id={gridId}
          width="12"
          height="12"
          patternUnits="userSpaceOnUse"
        >
          {studioCanvas && <path d="M6 0V12M0 6H12" fill="none" stroke="#d8d5cb" strokeWidth=".38"/>}
          <path
            d="M0 0H12V12H0Z"
            fill="none"
            stroke={studioCanvas ? "#c9c8bc" : "#e9e6de"}
            strokeWidth=".6"
          />
        </pattern>
        <pattern
          id={gridId + "-major"}
          width="60"
          height="60"
          patternUnits="userSpaceOnUse"
        >
          <rect width="60" height="60" fill={"url(#" + gridId + ")"} />
          <path
            d="M0 0H60V60H0Z"
            stroke={studioCanvas ? "#aeafa1" : "#e9e6de"}
            strokeWidth="1.3"
            fill="none"
          />
        </pattern>
        {studioCanvas && <pattern id={gridId+"-metal"} width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 6V0H6" stroke="#b49c75" strokeWidth=".55" fill="none"/>
        </pattern>}
        {studioCanvas && <pattern id={gridId+"-wood"} width="40" height="14" patternUnits="userSpaceOnUse">
          <rect width="40" height="14" fill="var(--plan-wood, #e5d4b8)"/>
          <path d="M0 3Q9 2 19 3T40 3M4 10Q15 8 29 10M25 6Q28 5 32 6" fill="none" stroke="#927858" opacity=".27" strokeWidth=".55"/>
        </pattern>}
      </defs>
      <rect width={r.width} height={r.depth} fill="#fbfaf7" />
      <rect
        width={r.width}
        height={r.depth}
        fill={"url(#" + gridId + "-major)"}
      />
      {pieces.map((it, index) => {
        const f = furnitureType(it.product), p = c[it.product];
        if (!f && !p) return null;
        const footprint = f ?? p, size = pieceExtent(it, c);
        const a = ghost?.key === it.key ? ghost : it;
        const kind = f?.shape ?? equipmentKind(p);
        const label = f ? furnitureName(f, locale) : productName(p, locale) + " · " + p.sku;
        const rotated = it.rotation === 90 ? `translate(${size.w} 0) rotate(90)` :
          it.rotation === 180 ? `translate(${size.w} ${size.h}) rotate(180)` :
          it.rotation === 270 ? `translate(0 ${size.h}) rotate(270)` : undefined;
        return (
          <g
            key={it.key}
            data-piece={it.key}
            data-plan-type={f ? it.product : kind}
            transform={"translate(" + a.x + " " + a.y + ")"}
            className={"piece piece-" + kind + (onMove ? " movable" : "")}
            role={onSelect ? "button" : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-pressed={onSelect ? sel === it.key : undefined}
            aria-label={label + " · " + (boardLabels?.piece ?? "图中编号") + " " + (index + 1)}
            onKeyDown={(e) => {
              if (onSelect && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                onSelect(it.key);
              }
            }}
            onPointerDown={(e) => {
              if (!onSelect && !onMove) return;
              e.preventDefault();
              onSelect?.(it.key);
              if (!onMove) return;
              const v = point(e);
              drag.current = {
                key: it.key,
                ox: it.x,
                oy: it.y,
                sx: v.x,
                sy: v.y,
              };
              svg.current?.setPointerCapture(e.pointerId);
            }}
          >
            <title>{label} · {footprint.widthIn} × {footprint.depthIn} in</title>
            <rect width={size.w} height={size.h} fill="transparent"/>
            <g transform={rotated}>{f ? <FurnitureSymbol type={f} grain={studioCanvas ? gridId+"-wood" : undefined}/> : <EquipmentSymbol product={p} grid={studioCanvas ? gridId+"-metal" : undefined}/>}</g>
            {sel === it.key && (
              <rect
                className="selection-ring"
                x="-2"
                y="-2"
                width={size.w + 4}
                height={size.h + 4}
                rx="3"
              />
            )}
            <text
              x={size.w / 2}
              y={size.h / 2}
              className="piece-number"
              fontSize={Math.min(10, size.w / 3, size.h / 2)}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#293b32"
            >
              {index + 1}
            </text>
          </g>
        );
      })}
      {clearance && <DimensionLine {...clearance} size={Math.max(r.width,r.depth)*.022}/>}
      <RoomOutline room={r} label={boardLabels?.entrance ?? "入口"}
        hint={boardLabels?.moveEntrance ?? "按住入口沿墙拖动"}
        onChange={onEntranceChange} onPreview={onEntrancePreview} onScaleChange={onScaleChange} onSelect={() => onSelect?.("")} />
      {ruler && <PlanRuler key={[r.template,r.width,r.depth].join("-")} room={r} snap={Boolean(snap)} hint={ruler.hint} onClose={ruler.close}/>}
    </svg>
  );
}
export function RoomSetup({
  d,
  change,
  c,
  openPlan,
  policy,
}: {
  d: Draft;
  change: (d: Draft) => void;
  c: Catalog;
  openPlan: () => void;
  policy: Policy;
}) {
  const [preview, setPreview] = useState<ReadyMadeRoom | undefined>();
  function setRoom(r: Room) {
    const room = { ...r, ...fitEntrance(r, r.door, r.position) };
    if (!getRoomTemplate(room)) delete room.template;
    change({ ...d, ...withPlanPieces(room, planPieces(d).map(i => clampPiece(i, room, c))) });
  }
  return (
    <div className="room-grid">
      <section>
        <h1>准备摆放餐饮设备的房间有多大？</h1>
        <p className="lede">输入墙到墙的尺寸，再按住图上的入口沿墙拖动。</p>
        <div className="pair">
          {(["width", "depth"] as const).map((k, i) => (
            <label className="field" key={k}>
              {i ? "房间长度" : "房间宽度"}（英尺）
              <input
                type="number"
                min="10"
                max="120"
                step="0.5"
                key={d.room[k]}
                defaultValue={d.room[k] / 12}
                onBlur={(e) =>
                  setRoom({
                    ...d.room,
                    [k]:
                      Math.round(
                        Math.max(
                          10,
                          Math.min(120, Number(e.target.value) || 10),
                        ) * 2,
                      ) * 6,
                  })
                }
              />
            </label>
          ))}
        </div>
        <p className="muted">
          房间面积　
          <strong>
            {((d.room.width * d.room.depth) / 144).toLocaleString()} 平方英尺
          </strong>
        </p>
        <ChoiceGroup
          label="入口在哪面墙？"
          columns={4}
          value={d.room.door}
          options={[
            { value: "top", label: "上墙" },
            { value: "bottom", label: "下墙" },
            { value: "left", label: "左墙" },
            { value: "right", label: "右墙" },
          ]}
          onChange={(door) => setRoom({ ...d.room, door })}
        />
        <label className="field">
          入口位置 · {Math.round(d.room.position * 100)}%
          <input
            type="range"
            min={entranceWidth / 2 / wallLength(d.room)}
            max={1 - entranceWidth / 2 / wallLength(d.room)}
            step="any"
            value={d.room.position}
            onChange={(e) =>
              setRoom({ ...d.room, position: Number(e.target.value) })
            }
          />
        </label>
        <Discount d={d} change={change} policy={policy} columns={2} />
        <h2 lang="en">Start with a ready-made room</h2>
        <div
          className="actions templates"
          onPointerLeave={() => setPreview(undefined)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget))
              setPreview(undefined);
          }}
        >
          {readyMadeRooms.map((preset) => (
            <button
              key={preset.id}
              lang="en"
              onPointerEnter={() => setPreview(preset)}
              onFocus={() => setPreview(preset)}
              onClick={() => {
                const room = templateRoom(preset);
                change({ ...d, mode: "plan", room, items: templateItems(preset), discount: 0 });
                openPlan();
              }}
            >
              {preset.name}, {preset.widthFt} × {preset.depthFt} ft
            </button>
          ))}
        </div>
      </section>
      <div className="boardbox static-board">
        <Board
          room={preview ? templateRoom(preview) : d.room}
          items={preview ? templateItems(preview) : d.items}
          c={c}
          onEntranceChange={preview ? undefined : next => setRoom({ ...d.room, ...next })}
        />
      </div>
    </div>
  );
}
export default function Planner({
  d: stored,
  change,
  c,
}: {
  d: Draft;
  change: (d: Draft) => void;
  c: Catalog;
}) {
  const plan = matchStoredPlan(stored, c);
  const d = plan === stored ? stored : { ...stored, ...plan };
  const [query, setQuery] = useState(""),
    [cat, setCat] = useState(""),
    [sel, setSel] = useState(""),
    [snap, setSnap] = useState(true);
  type PlanState = Pick<Draft, "items" | "room">;
  const [history, setHistory] = useState<PlanState[]>([]),
    [redo, setRedo] = useState<PlanState[]>([]);
  const preset = getRoomTemplate(d.room);
  const [limit, limitSet] = useState(25);
  const available = Object.values(c).filter((p) => p.placeable);
  const found = findProducts(
    available.filter((p) => !cat || p.category === cat),
    query,
  );
  const pieces = planPieces(d);
  const { products, unknown } = placedProducts(pieces, c);
  const choice = pieces.find((i) => i.key === sel);
  const nameOf = (id:string) => {const f=furnitureType(id);return f ? furnitureName(f,"zh-CN") : c[id] ? productName(c[id],"zh-CN") : id};
  const issues = roomChecks(d, c);
  const floorArea = (d.room.width * d.room.depth) / 144;
  const equipmentArea = d.items.reduce((sum, item) => {
    const { w, h } = pieceExtent(item, c);
    return sum + (w * h) / 144;
  }, 0);
  const familiesShown = Object.keys(families).filter((k) =>
    found.some((p) => p.category === k),
  );
  const filtered = Boolean(query.trim() || cat);
  function record(items: Piece[], room = d.room) {
    setHistory((a) => [...a.slice(-39), { items: d.items, room: d.room }]);
    setRedo([]);
    change({ ...d, items, room });
  }
  function recordPieces(pieces:Piece[]) {
    const plan=withPlanPieces(d.room,pieces);
    record(plan.items,plan.room);
  }
  function add(id: string) {
    const next = place(id, pieces, d.room, c);
    recordPieces([...pieces, next]);
    setSel(next.key);
  }
  return (
    <div className="plan-grid">
      <aside className="panel palette">
        <h2>添加设备</h2>
        <details><summary>桌椅与卡座</summary>{furnitureTypes.map(([id,f])=><button key={id} onClick={()=>add(id)}>{furnitureName(f,"zh-CN")} · {f.seats} 座</button>)}</details>
        <div className="palette-filter">
          <label className="field">
            型号或名称
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                limitSet(25);
              }}
            />
          </label>
          <label className="field">
            设备类别
            <select
              value={cat}
              onChange={(e) => {
                setCat(e.target.value);
                limitSet(25);
              }}
            >
              <option value="">全部可摆放设备</option>
              {Array.from(new Set(available.map((p) => p.category))).map(
                (x) => (
                  <option key={x} value={x}>
                    {families[x] || x}
                  </option>
                ),
              )}
            </select>
          </label>
        </div>
        <div
          className="palette-groups"
          role="region"
          aria-label="可摆放设备目录"
          tabIndex={0}
        >
          {familiesShown.map((group) => {
            const matches = found.filter((p) => p.category === group);
            const shown = filtered
              ? found.slice(0, limit).filter((p) => p.category === group)
              : matches.slice(0, 3);
            if (!shown.length) return null;
            return (
              <section className="palette-group" key={group}>
                <h3>{families[group]}</h3>
                <div className="palette-list">
                  {shown.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => add(p.id)}
                      title={p.name + " · " + usd(p.priceCents)}
                    >
                      <span
                        className={"palette-icon icon-" + drawingKind(group)}
                        aria-hidden="true"
                      />
                      <strong>{productName(p,"zh-CN")}</strong>
                      <small>{productUse(p,"zh-CN")} · {seatingLabel(p,"zh-CN")}</small><small>Model ID · {p.sku}</small>
                      <small>
                        {p.widthIn} × {p.depthIn} in · {usd(p.priceCents)}
                      </small>
                    </button>
                  ))}
                  {!filtered && matches.length > shown.length && (
                    <button
                      className="more-models"
                      onClick={() => {
                        setCat(group);
                        limitSet(25);
                      }}
                    >
                      查看该类全部 {matches.length} 个型号
                    </button>
                  )}
                </div>
              </section>
            );
          })}
          {filtered && found.length > limit && (
            <button className="small-btn" onClick={() => limitSet(limit + 25)}>
              显示更多型号
            </button>
          )}
          {!found.length && <p className="muted">没有匹配的可摆放设备。</p>}
        </div>
      </aside>
      <article className="stage">
        <h1>摆放你的设备</h1>
        <p className="lede">
          从目录添加设备，拖动改变位置。点击画布编号或清单中的设备即可编辑。
        </p>
        <div className="toolbar">
          <button
            disabled={!history.length}
            onClick={() => {
              setRedo((a) => [...a, { items: d.items, room: d.room }]);
              change({ ...d, ...history[history.length - 1] });
              setHistory((a) => a.slice(0, -1));
            }}
          >
            撤销
          </button>
          <button
            disabled={!redo.length}
            onClick={() => {
              setHistory((a) => [...a, { items: d.items, room: d.room }]);
              change({ ...d, ...redo[redo.length - 1] });
              setRedo((a) => a.slice(0, -1));
            }}
          >
            重做
          </button>
          <button aria-pressed={snap} onClick={() => setSnap(!snap)}>
            网格吸附 {snap ? "开" : "关"}
          </button>
          <button
            disabled={!pieces.length && !preset}
            onClick={() => {
              const room = { ...d.room };
              delete room.template;
              room.furniture = [];
              record([], room);
              setSel("");
            }}
          >
            清空平面图
          </button>
          <small>
            房间 {d.room.width / 12} × {d.room.depth / 12} ft，每格 1 英尺
          </small>
        </div>
        <div className="boardbox">
          <Board
            room={d.room}
            items={d.items}
            c={c}
            sel={sel}
            snap={snap}
            onSelect={setSel}
            onEntranceChange={next => record(d.items, { ...d.room, ...next })}
            onMove={(k, x, y) =>
              recordPieces(pieces.map((i) => (i.key === k ? { ...i, x, y } : i)))
            }
          />
        </div>
        <div className="selection-bar">
          <label>
            <span className="sr-only">选中设备</span>
            <select
              value={choice?.key || ""}
              onChange={(e) => setSel(e.target.value)}
            >
              <option value="">在图中或列表中选择</option>
              {pieces.map((i, n) => (
                <option value={i.key} key={i.key}>
                  {n + 1}. {nameOf(i.product)} {c[i.product]?.sku}
                </option>
              ))}
            </select>
          </label>
          {choice && (
            <div className="selection-actions">
              <select aria-label="替换图中类型" value={choice.product} onChange={e=>recordPieces(pieces.map(p=>p===choice?clampPiece({...p,product:e.target.value},d.room,c):p))}>
                {furnitureType(choice.product) ? furnitureTypes.map(([id,f])=><option key={id} value={id}>{furnitureName(f,"zh-CN")}</option>)
                  : Object.values(c).filter(p=>p.placeable).map(p=><option key={p.id} value={p.id}>{productName(p,"zh-CN")} · {p.sku}</option>)}
              </select>
              <button
                onClick={() =>
                  recordPieces(
                    pieces.map((i) =>
                      i === choice
                        ? clampPiece(
                            { ...i, rotation: (i.rotation + 90) % 360 },
                            d.room,
                            c,
                          )
                        : i,
                    ),
                  )
                }
              >
                旋转 90°
              </button>
              <button onClick={() => add(choice.product)}>复制</button>
              <button
                onClick={() => {
                  recordPieces(pieces.filter((x) => x !== choice));
                  setSel("");
                }}
              >
                移除
              </button>
            </div>
          )}
        </div>
      </article>
      <aside className="panel plan-side">
        <div className="stat">
          <span>已摆放设备</span><strong>{Array.from(products.values()).reduce((sum,group)=>sum+group.pieces.length,0)}</strong>
          <small>{seatsIn(d.room)} 个座位 · 房间面积 {floorArea.toLocaleString()} 平方英尺</small>
        </div>
        {Array.from(products, ([id,{product, pieces: group}])=><p key={id}>
          <button type="button" onClick={()=>setSel(group[0].key)}>
            {productName(product,"zh-CN")} × {group.length}
          </button><br/><small>{product.sku} · {product.detail}</small>
          <br/><small>{usd(product.priceCents)} × {group.length} · {usd(product.priceCents * group.length)}</small>
        </p>)}
        {Array.from(unknown, ([id,group])=><p key={id}>
          <button type="button" onClick={()=>setSel(group[0].key)}>待匹配型号 · {id}</button>
        </p>)}
        {d.items.length > 0 && (
          <p className="footprint-note">
            按目录宽深计算，设备投影合计{" "}
            <strong>
              {equipmentArea.toLocaleString(undefined, {
                maximumFractionDigits: 1,
              })}{" "}
              平方英尺
            </strong>
            ，约占房间面积的 {((equipmentArea / floorArea) * 100).toFixed(1)}%。
          </p>
        )}
        <div className="stat">
          <span>图中设备目录总价</span>
          <b>{usd(amounts({ ...d, cart: [] }, c).gross)}</b>
        </div>
        <h3>布局检查</h3>
        {issues.length ? (
          issues.slice(0, 10).map((s, i) => (
            <p key={i} className="warning">
              {s}
            </p>
          ))
        ) : (
          <p className={d.items.length ? "note space-ok" : "note"}>
            {d.items.length ? "当前未发现重叠、越界或入口占用。" : "从左侧加入第一件设备。"}
          </p>
        )}
        <p className="form-hint">检查设备间距、重叠和入口通行空间。</p>
      </aside>
    </div>
  );
}
