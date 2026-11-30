import { useState } from "react";
import { designDocs } from "../data/designDocs";
export default function DesignDocPanel({ close }: { close: () => void }) {
  const [index, choose] = useState(0),
    [copied, setCopied] = useState(false);
  const doc = designDocs[index];
  return (
    <aside className="design-panel" aria-label="设计说明">
      <div className="section-head">
        <h2>设计说明</h2>
        <button onClick={close}>关闭</button>
      </div>
      <div className="tabs">
        {designDocs.map((d, i) => (
          <button
            key={d.title}
            aria-selected={i === index}
            onClick={() => {
              choose(i);
              setCopied(false);
            }}
          >
            {d.title}
          </button>
        ))}
      </div>
      <h3>{doc.title}</h3>
      <p>{doc.text}</p>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(doc.title + "\n" + doc.text);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "已复制" : "复制说明"}
      </button>
    </aside>
  );
}
