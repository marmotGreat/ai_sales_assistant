import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { entranceWidth, fitEntrance, horizontalWall, wallLength, type Entrance, type Room } from "../lib/model";

type Props = {
  room: Room;
  label: string;
  hint?: string;
  onChange?: (next: Entrance) => void;
  onPreview?: (next: Entrance | null) => void;
  onScaleChange?: (pixelsPerInch: number) => void;
  onSelect?: () => void;
};
type Gesture = {
  pointer: number;
  start: DOMPoint;
  center: { x: number; y: number };
  last: Entrance;
  moved: boolean;
};
const rotations: Record<string, number> = { top: 0, right: 90, bottom: 180, left: -90 };

function floorPoint(event: PointerEvent<SVGGElement>) {
  const matrix = event.currentTarget.ownerSVGElement?.getScreenCTM();
  return matrix && new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
}

export default function RoomOutline({ room, label, hint, onChange, onPreview, onSelect, onScaleChange }: Props) {
  const handle = useRef<SVGGElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [preview, setPreview] = useState<Entrance | null>(null);
  const [pixel, setPixel] = useState(1);
  const editable = Boolean(onChange);
  const { width, depth } = room;
  const { door, position } = preview ?? fitEntrance(room, room.door, room.position);
  const horizontal = horizontalWall(door);
  const length = wallLength(room, door);
  const along = position * length;
  const x = horizontal ? along : door === "left" ? 0 : width;
  const y = horizontal ? (door === "top" ? 0 : depth) : along;
  const angle = rotations[door];
  const half = entranceWidth / 2;

  // Keep annotations legible at different room sizes and canvas zoom levels.
  useEffect(() => {
    const svg = handle.current?.ownerSVGElement;
    if (!editable || !svg) return;
    const measure = () => {
      const scale = svg.getScreenCTM()?.a;
      if (scale && scale > 0) { setPixel(1 / scale); onScaleChange?.(scale); }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [editable, width, depth, onScaleChange]);
  const unit = editable ? pixel : Math.max(width, depth) / 480;

  function placementAt(event: PointerEvent<SVGGElement>, drag: Gesture): Entrance {
    const point = floorPoint(event);
    if (!point) return drag.last;
    const dx = point.x - drag.start.x, dy = point.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 2 * unit) return drag.last;
    drag.moved = true;
    const px = Math.max(0, Math.min(width, drag.center.x + dx));
    const py = Math.max(0, Math.min(depth, drag.center.y + dy));
    const distances: Record<string, number> = { top: py, bottom: depth - py, left: px, right: width - px };
    let wall = drag.last.door;
    for (const candidate of Object.keys(distances)) {
      if (distances[candidate] + 2 * unit < distances[wall]) wall = candidate;
    }
    const offset = Math.round(horizontalWall(wall) ? px : py);
    return fitEntrance(room, wall, offset / wallLength(room, wall));
  }

  function begin(event: PointerEvent<SVGGElement>) {
    if (!onChange || !event.isPrimary || event.button !== 0 || gesture.current) return;
    const start = floorPoint(event);
    if (!start) return;
    event.preventDefault();
    onSelect?.();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { pointer: event.pointerId, start, center: { x, y }, last: { door, position }, moved: false };
  }
  function move(event: PointerEvent<SVGGElement>) {
    const drag = gesture.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    const next = placementAt(event, drag);
    if (next.door === drag.last.door && next.position === drag.last.position) return;
    drag.last = next;
    setPreview(next);
    onPreview?.(next);
  }
  function cancel() {
    gesture.current = null;
    setPreview(null);
    onPreview?.(null);
  }
  function finish(event: PointerEvent<SVGGElement>) {
    const drag = gesture.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    const next = placementAt(event, drag);
    cancel();
    if (drag.moved && (next.door !== room.door || next.position !== room.position)) onChange?.(next);
  }
  function keyDown(event: KeyboardEvent<SVGGElement>) {
    if (!onChange) return;
    if (event.key === "Escape" && gesture.current) {
      event.currentTarget.releasePointerCapture(gesture.current.pointer);
      cancel();
      return;
    }
    const step = event.shiftKey ? 12 : 1;
    const offsets: Record<string, number> = { Home: 0, End: length,
      [horizontal ? "ArrowLeft" : "ArrowUp"]: along - step,
      [horizontal ? "ArrowRight" : "ArrowDown"]: along + step };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    event.stopPropagation();
    const next = fitEntrance(room, door, offsets[event.key] / length);
    if (next.position !== position) onChange(next);
  }
  const labelX = x + (horizontal ? 0 : (door === "left" ? -1 : 1) * 16 * unit);
  const labelY = y + (horizontal ? (door === "top" ? -1 : 1) * 16 * unit : 0);
  const dimY = door === "top" ? depth + 15 * unit : -15 * unit;
  const dimX = door === "left" ? width + 15 * unit : -15 * unit;
  return <>
    <rect className="floor-wall" width={width} height={depth} />
    <g ref={handle} className={"floor-entrance" + (editable ? " editable" : "")}
      data-entrance={door} data-position={position} data-dragging={Boolean(preview)}
      role={editable ? "slider" : undefined} tabIndex={editable ? 0 : undefined}
      aria-label={editable ? label : undefined} aria-orientation={editable ? (horizontal ? "horizontal" : "vertical") : undefined}
      aria-valuemin={editable ? half : undefined} aria-valuemax={editable ? length - half : undefined}
      aria-valuenow={editable ? Number(along.toFixed(2)) : undefined}
      aria-valuetext={editable ? Number((along / 12).toFixed(2)) + " ft" : undefined}
      onFocus={editable ? onSelect : undefined} onKeyDown={keyDown}
      onPointerDown={begin} onPointerMove={move} onPointerUp={finish}
      onPointerCancel={e => { if (gesture.current?.pointer === e.pointerId) cancel(); }}
      onLostPointerCapture={e => { if (gesture.current?.pointer === e.pointerId) cancel(); }}>
      {editable && <title>{hint}</title>}
      <g transform={`translate(${x} ${y}) rotate(${angle})`}>
        <path className="door-swing" d={`M${-half} 0v${entranceWidth}a${entranceWidth} ${entranceWidth} 0 0 0 ${entranceWidth} ${-entranceWidth}Z`} />
        <path className="door-leaf" d={`M${-half} 0v${entranceWidth}`} />
        {editable && <line className="door-halo" x1={-half} x2={half} />}
        <line className="floor-door" x1={-half} x2={half} />
        {editable && <line className="door-hit" x1={-half} x2={half} />}
      </g>
      <text className="door-label" transform={`translate(${labelX} ${labelY}) rotate(${horizontal ? 0 : -90})`}
        textAnchor="middle" dominantBaseline="central" style={{ fontSize: 12 * unit }}>{label}</text>
    </g>
    <g className="floor-dimensions" style={{ fontSize: 11 * unit }}>
      <text className="floor-dim" x={width / 2} y={dimY} textAnchor="middle" dominantBaseline="central">{width / 12} ft</text>
      <text className="floor-dim" transform={`translate(${dimX} ${depth / 2}) rotate(-90)`}
        textAnchor="middle" dominantBaseline="central">{depth / 12} ft</text>
    </g>
  </>;
}
