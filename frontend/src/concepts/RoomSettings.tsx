import { ArrowRight, ChevronDown, ChevronRight } from "lucide-react";
import { entranceWidth, fitEntrance, horizontalWall, wallLength, type Entrance, type Room } from "../lib/model";
import { getRoomTemplate, readyMadeRooms, presetPriceLabel, templateRoom, type ReadyMadeRoom } from "../lib/readyMadeRooms";
import { seatsIn } from "../lib/diningFurniture";
import { useText } from "./model";
import { useDesk } from "./context";

type MeasureProps = {
  label: string;
  name: string;
  value: number;
  min: number;
  max: number;
  step: number | "any";
  onCommit: (value: number) => void;
};
function Measure({ label, name, value, min, max, step, onCommit }: MeasureProps) {
  return <label className="lx-measure">
    {label}
    <span>
      <input key={value} name={name} type="number" required defaultValue={value}
        min={min} max={max} step={step}
        onBlur={e => {
          const input = e.currentTarget;
          if (input.validity.valid && input.valueAsNumber !== value) onCommit(input.valueAsNumber);
        }}
        onKeyDown={e => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (e.currentTarget.reportValidity()) e.currentTarget.blur();
          }
        }} />
      <span aria-hidden="true">ft</span>
    </span>
  </label>;
}

type Props = {
  formId: string;
  room: Room;
  preview: Entrance | null;
  names: string[];
  onMode: (preset?: ReadyMadeRoom) => void;
  onResize: (width: number, depth: number) => void;
  onEntrance: (value: Entrance) => void;
  onNext: () => void;
};
export default function RoomSettings({ formId, room, preview, names, onMode, onResize, onEntrance, onNext }: Props) {
  const t = useText();
  const { locale, catalog } = useDesk();
  const { door, position } = preview ?? fitEntrance(room, room.door, room.position);
  const wallNames: Record<string, string> = {
    top: t("Top wall", "上墙", "上牆", "Pared superior"),
    bottom: t("Bottom wall", "下墙", "下牆", "Pared inferior"),
    left: t("Left wall", "左墙", "左牆", "Pared izquierda"),
    right: t("Right wall", "右墙", "右牆", "Pared derecha"),
  };
  const from = horizontalWall(door)
    ? t("From the left", "距左端", "距左端", "Desde la izquierda")
    : t("From the top", "距上端", "距上端", "Desde arriba");
  const span = wallLength(room, door);
  const offset = Number((position * span / 12).toFixed(2));
  const sizeMenu = t("Quick sizes", "常用尺寸", "常用尺寸", "Medidas rápidas");
  const chosen = getRoomTemplate(room);
  return <form className="lx-room-settings" id={formId} onSubmit={e => { e.preventDefault(); onNext(); }}>
    <fieldset className="lx-room-modes">
      <legend>{t("Room mode", "房间模式", "房間模式", "Tipo de sala")}</legend>
      <div>
        <button type="button" data-room="blank" aria-pressed={!chosen} onClick={e => { e.currentTarget.form?.reset(); onMode(); }}>
          <b>{t("Empty room", "空房间", "空房間", "Sala vacía")}</b><small>{t("Custom dimensions", "可自定义尺寸", "可自訂尺寸", "Medidas propias")}</small>
        </button>
        {readyMadeRooms.map((p, i) => <button type="button" key={p.id} data-room={p.id} aria-pressed={chosen?.id === p.id}
          onClick={e => { e.currentTarget.form?.reset(); onMode(p); }}>
          <b>{names[i]}</b><small>{p.widthFt} × {p.depthFt} ft · {seatsIn(templateRoom(p))} {t("seats", "座", "座", "plazas")}</small><small>{presetPriceLabel(p,catalog)} · {t("Standard finishes","标准配置","標準配置","Acabados estándar")}</small>
        </button>)}
      </div>
    </fieldset>
    <section>
      <div className="lx-settings-head">
        <h2>{t("Room size", "房间尺寸", "房間尺寸", "Dimensiones")}</h2>
        <label className="lx-size-menu"><span>{sizeMenu}<ChevronDown size={13}/></span>
          <select aria-label={sizeMenu} value="" onChange={e => {
            const preset = readyMadeRooms.find(p => p.id === e.target.value);
            if (preset) onResize(preset.widthFt * 12, preset.depthFt * 12);
          }}>
            <option value="" disabled>{sizeMenu}</option>
            {readyMadeRooms.map((p, i) => <option key={p.id} value={p.id}>{names[i]} · {p.widthFt} × {p.depthFt} ft</option>)}
          </select>
        </label>
      </div>
      <div className="lx-size-fields">
        <Measure name="width" label={t("Width", "宽度", "寬度", "Ancho")} value={room.width / 12} min={8} max={150} step={0.5}
          onCommit={w => onResize(w * 12, room.depth)} />
        <Measure name="depth" label={t("Length", "长度", "長度", "Largo")} value={room.depth / 12} min={8} max={150} step={0.5}
          onCommit={h => onResize(room.width, h * 12)} />
      </div>
      <div className="lx-area-readout"><span>{t("Floor area", "地面面积", "地面面積", "Superficie")}</span>
        <strong>{(room.width * room.depth / 144).toLocaleString(locale)} ft²</strong></div>
    </section>
    <section className="lx-entrance-settings">
      <h2>{t("Entrance", "入口位置", "入口位置", "Entrada")}</h2>
      <p className="lx-door-readout"><i aria-hidden="true" />{wallNames[door]}<span>·</span>{from} {offset.toLocaleString(locale)} ft</p>
      <p className="lx-door-help">{t("Drag the entrance along a wall or around a corner.", "沿墙拖动入口，经过墙角即可换墙。", "沿牆拖動入口，經過牆角即可換牆。", "Arrastra la entrada por la pared y dobla la esquina para cambiar de lado.")}</p>
      <details className="lx-door-precision">
        <summary><ChevronRight size={14}/>{t("Set exact position", "精确定位", "精確定位", "Ajustar posición")}</summary>
        <div className="lx-size-fields">
          <label>{t("Wall", "所在墙面", "所在牆面", "Pared")}
            <select value={door} onChange={e => onEntrance(fitEntrance(room, e.target.value, position))}>
              {Object.entries(wallNames).map(([wall, name]) => <option key={wall} value={wall}>{name}</option>)}
            </select>
          </label>
          <Measure name="offset" label={from} value={offset} min={entranceWidth / 24} max={(span - entranceWidth / 2) / 12} step="any"
            onCommit={ft => onEntrance(fitEntrance(room, door, ft * 12 / span))} />
        </div>
      </details>
    </section>
    <button className="lx-dark lx-start-layout" type="submit">{t("Start placing", "开始布置", "開始配置", "Empezar a distribuir")}<ArrowRight size={16}/></button>
  </form>;
}
