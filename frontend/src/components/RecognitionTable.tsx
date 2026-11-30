import { useId, type ReactNode } from "react";

export type ResultColumn = { key: string; label: string; note?: string };

export default function RecognitionTable({ id, label, columns, empty, children }: {
  id?: string;
  label: string;
  columns: ResultColumn[];
  empty?: string;
  children: ReactNode;
}) {
  const fallbackId = useId();
  const tableId = id ?? fallbackId;
  return <div className="recognition-scroll" role="region" aria-label={label} tabIndex={0}>
    <table className="recognition-table" id={tableId} aria-label={label}>
      <colgroup>{columns.map(c => <col key={c.key} className={"rec-col-" + c.key}/>)}</colgroup>
      <thead><tr>{columns.map(c => <th key={c.key} id={tableId + "-" + c.key} scope="col">
        {c.label}{c.note && <small>{c.note}</small>}
      </th>)}</tr></thead>
      <tbody>{empty ? <tr><td className="rec-empty" colSpan={columns.length}>{empty}</td></tr> : children}</tbody>
    </table>
  </div>;
}
