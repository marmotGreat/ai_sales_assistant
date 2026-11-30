import type { Inquiry } from "./model";

// Older manual intakes used either the first 90 or 160 characters of the first line.
export function hasGeneratedManualSubject(q:Inquiry & {subjectExplicit?:boolean}){
  if(q.subjectExplicit!==undefined || q.floorPlan || !/^U-[0-9a-f]{12}$/i.test(q.id))return false;
  const doc=q.docs?.[0];
  if(doc?.kind!=="text" || !doc.text)return false;
  const first=doc.text.trim().split(/\r?\n/,1)[0];
  return q.subject===first.slice(0,160) || q.subject===Array.from(first).slice(0,90).join("");
}
