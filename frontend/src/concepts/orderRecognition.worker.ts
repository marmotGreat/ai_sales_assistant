import type { Catalog } from "../lib/model";
import type { DocumentSource } from "./model";
import { demands } from "./sources";

export type RecognitionInput = {
  docs: DocumentSource[];
  edits: Record<string, unknown>;
  catalog: Catalog;
};

self.onmessage = ({data}: MessageEvent<RecognitionInput>) => {
  self.postMessage(demands(data.docs, data.edits, data.catalog));
};
