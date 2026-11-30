import { useEffect, useMemo, useState } from "react";
import type { Catalog } from "../lib/model";
import type { DocumentSource } from "./model";
import type { RecognitionInput } from "./orderRecognition.worker";
import { demands, type Demand } from "./sources";

type Result = {input: RecognitionInput; attempt: number; rows: Demand[] | null};

export function useOrderRecognition(docs: DocumentSource[], edits: Record<string, unknown> | undefined, catalog: Catalog, processing: boolean) {
  const input = useMemo(() => ({docs, edits: edits ?? {}, catalog}), [docs, edits, catalog]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>();

  useEffect(() => {
    if (processing) return;
    let active = true;
    let worker: Worker | undefined;
    function finish(rows: Demand[] | null) {
      if (active) setResult({input, attempt, rows});
      worker?.terminate();
    }
    try {
      if (typeof Worker === "undefined") {
        finish(demands(input.docs, input.edits, input.catalog));
      } else {
        worker = new Worker(new URL("./orderRecognition.worker.ts", import.meta.url));
        worker.onmessage = ({data}: MessageEvent<Demand[]>) => finish(data);
        worker.onerror = event => { event.preventDefault(); finish(null); };
        worker.onmessageerror = () => finish(null);
        worker.postMessage(input);
      }
    } catch {
      finish(null);
    }
    return () => { active = false; worker?.terminate(); };
  }, [input, attempt, processing]);

  const current = !processing && result?.input === input && result.attempt === attempt ? result : undefined;
  const items=processing||current?.rows===null?[]:current?.rows??result?.rows??[];
  return {items, loading: !current, failed: current?.rows === null, retry: () => setAttempt(n => n + 1)};
}
