import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./RecognitionTable.module.css";

export type ResultColumn = { key: string; label: string; note?: string };

export default function RecognitionTable({ id, label, columns, empty, children, fillPanel = false }: {
  id?: string;
  label: string;
  columns: ResultColumn[];
  empty?: string;
  children: ReactNode;
  fillPanel?: boolean;
}) {
  const fallbackId = useId();
  const tableId = id ?? fallbackId;
  const [anchor,setAnchor]=useState<HTMLElement|null>(null);
  useEffect(()=>{
    if(!anchor)return;
    const clear=()=>setAnchor(null);
    window.addEventListener("scroll",clear,true);
    window.addEventListener("resize",clear);
    window.addEventListener("keydown",clear);
    return ()=>{
      window.removeEventListener("scroll",clear,true);
      window.removeEventListener("resize",clear);
      window.removeEventListener("keydown",clear);
    };
  },[anchor]);
  const rect=anchor?.isConnected?anchor.getBoundingClientRect():null;
  const fullText=anchor?.dataset.fullText;
  const width=rect?Math.min(416,window.innerWidth-16):0;
  const above=rect && rect.top>window.innerHeight-rect.bottom;
  const region = <div className="recognition-scroll" role="region" aria-label={label} tabIndex={0}
    onMouseOver={e=>setAnchor((e.target as Element).closest<HTMLElement>("[data-full-text]"))}
    onMouseLeave={()=>setAnchor(null)} onPointerDown={()=>setAnchor(null)}>
    <table className="recognition-table" id={tableId} aria-label={label}>
      <colgroup>{columns.map(c => <col key={c.key} className={"rec-col-" + c.key}/>)}</colgroup>
      <thead><tr>{columns.map(c => <th key={c.key} id={tableId + "-" + c.key} scope="col">
        {c.label}{c.note && <small>{c.note}</small>}
      </th>)}</tr></thead>
      <tbody>{empty ? <tr><td className="rec-empty" colSpan={columns.length}>{empty}</td></tr> : children}</tbody>
      {fillPanel && <tfoot className="rec-table-fill" aria-hidden="true"><tr>
        {columns.map(column => <td key={column.key}/>)}
      </tr></tfoot>}
    </table>
    {rect && fullText && createPortal(<div role="tooltip" className={styles.fullText}
      style={{width,left:Math.max(8,Math.min(rect.left,window.innerWidth-width-8)),
        ...(above?{bottom:window.innerHeight-rect.top+4}:{top:rect.bottom+4})}}>{fullText}</div>,document.body)}
  </div>;
  return fillPanel ? <div className="recognition-table-frame">{region}</div> : region;
}
