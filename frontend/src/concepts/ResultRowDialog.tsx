import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import CatalogModelSelect from "../components/CatalogModelSelect";
import { uid } from "../lib/model";
import { modelOptionLabel } from "../lib/productText";
import { useDesk } from "./context";
import { useText, type SourceLang } from "./model";
import { useOrder } from "./ordering";
import type { Demand } from "./sources";

export function ResultRowButton({item, disabled, onClick}: {item?: Demand; disabled?: boolean; onClick: () => void}) {
  const t = useText();
  const label = item ? t("Delete row", "删除行", "刪除列", "Eliminar fila") + " · " + (item.product || item.label)
    : t("Add row", "新增行", "新增列", "Añadir fila");
  return <button type="button" data-row-action={item ? "remove" : "add"} disabled={disabled}
    onClick={onClick} aria-label={label} title={label}>
    {item ? <Trash2 size={15}/> : <><Plus size={14}/>{label}</>}
  </button>;
}

export function ResultRowDialog({inquiry, tab, sheet, language, action, onClose, onSaved}: {
  inquiry: string; tab: number; sheet: number; language: SourceLang; action: "add" | Demand;
  onClose: () => void; onSaved?: () => void;
}) {
  const d = useDesk(), t = useText(), order = useOrder(inquiry);
  const dialog = useRef<HTMLDialogElement>(null), locked = useRef(false), titleId = useId();
  const [key] = useState(() => "MANUAL:" + uid().toUpperCase());
  const [model,setModel] = useState(""), [quantity,setQuantity] = useState("1");
  const [busy,setBusy] = useState(false), [error,setError] = useState("");
  const adding = action === "add";
  const title = adding ? t("Add row", "新增行", "新增列", "Añadir fila") : t("Delete row", "删除行", "刪除列", "Eliminar fila");
  const qty = Number(quantity);
  const valid = !adding || (!!d.catalog[model] && Number.isInteger(qty) && qty >= 1 && qty <= 999999);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!valid || locked.current) return;
    locked.current = true; setBusy(true); setError("");
    try {
      const row = adding ? {operation:"add", item:key, model, qty, sheet} : {operation:"remove", item:action.key};
      await d.api("correct-result", {inquiry, tab, language, ...row});
      if (!adding && order.draft.cart.some(line => line.key === action.key)) order.remove(action.key);
      await d.refresh();
      onSaved?.();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      locked.current = false; setBusy(false);
    }
  }
  return <dialog ref={dialog} className="so-file-dialog so-assign-dialog" aria-labelledby={titleId}
    onCancel={e=>{e.preventDefault(); if(!locked.current)onClose();}}>
    <form onSubmit={save}>
      <header><h2 id={titleId}>{title}</h2></header>
      {adding ? <>
        <label>{t("Model ID","型号","型號","Modelo")}
          <CatalogModelSelect required autoFocus catalog={d.catalog} locale={d.locale} candidates={[]} value={model}
            onSelectModel={setModel} disabled={busy}/></label>
        <label>{t("Quantity","数量","數量","Cantidad")}
          <input type="number" required min={1} max={999999} step={1} value={quantity}
            onChange={e=>setQuantity(e.target.value)} disabled={busy}/></label>
      </> : <p>{d.catalog[action.product] ? modelOptionLabel(d.catalog[action.product],d.locale) : action.label}</p>}
      {error && <p className="lx-form-error" role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={onClose}>{t("Cancel","取消","取消","Cancelar")}</button>
        <button type="submit" className="lx-dark" disabled={busy || !valid}>{title}</button></footer>
    </form>
  </dialog>;
}
