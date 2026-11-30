import { usd, type Catalog, type Piece } from "../lib/model";
import { useText } from "./model";
import { furnitureType } from "../lib/diningFurniture";

type Props = {
  items: Piece[];
  catalog: Catalog;
  selected: string;
  onSelect: (key: string) => void;
  unitPrice: (product: string) => number | null;
  nameOf: (product: string) => string;
};

export function PlacedItemList({ items, catalog, selected, onSelect, unitPrice, nameOf }: Props) {
  const t = useText();
  const groups = new Map<string, { key: string; number: number }[]>();
  items.forEach((item, index) => {
    const entry = { key: item.key, number: index + 1 };
    const group = groups.get(item.product);
    if (group) group.push(entry);
    else groups.set(item.product, [entry]);
  });
  if (!items.length) return <p className="lx-muted">{t("The room is empty.", "房间内暂无设备。", "房間內暫無設備。", "La sala está vacía.")}</p>;
  const pending = t("Price pending", "待定价", "待定價", "Precio pendiente");
  return <ul className="lx-palette-list lx-placed-list" aria-label={t("Placed items", "已摆放清单", "已擺放清單", "Elementos colocados")}>
    {Array.from(groups, ([id, group]) => {
      const price = unitPrice(id), name = nameOf(id);
      return <li key={id} data-placed-product={id}>
        <button className="lx-placed-model" type="button" onClick={() => onSelect(group[0].key)}>
          <b>{name}</b><span data-placed-qty={group.length}>× {group.length}</span>
        </button>
        {catalog[id] && <small>{catalog[id].sku}</small>}
        <div className="lx-placed-amount"><small>{furnitureType(id) ? t("Layout only","仅作布局示意","僅作配置示意","Solo para el plano") : price === null ? pending : usd(price) + " × " + group.length}</small>
          {price !== null && <strong data-placed-total>{usd(price * group.length)}</strong>}
        </div>
        <div className="lx-piece-numbers">{group.map(piece => <button type="button" key={piece.key}
          data-select-piece={piece.key} aria-pressed={selected === piece.key}
          aria-label={name + " #" + piece.number} onClick={() => onSelect(piece.key)}>#{piece.number}</button>)}</div>
      </li>;
    })}
  </ul>;
}
