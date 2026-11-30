import type { DocumentSource, Mapping } from "../frontend/src/concepts/model";
import type { Evidence } from "../frontend/src/concepts/sources";
export function colName(index: number): string;
export function withSourceSpecs(fields:Evidence[]): Evidence[];
export function sourceMap(doc: DocumentSource, tab: number, sheet: number, edits: Record<string,unknown>): Mapping;
type CatalogMatch = (label:string) => string[];
export function textEvidence(doc: DocumentSource, tab: number, match?:CatalogMatch, saved?:Evidence[]): Evidence[];
export function documentEvidence(doc: DocumentSource, tab: number, edits?: Record<string,unknown>, match?:CatalogMatch): Evidence[];
