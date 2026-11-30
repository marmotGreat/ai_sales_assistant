import { createContext, useContext } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { CartRow, Catalog } from "../lib/model";
import type { OrderEntry } from "./stepHistory";
import type { Buyer, CheckBatch, DemoQuote, Inquiry, Locale, OrderDraft, Project, RoomStep, Scenario, Screen, SourceFocus, UserData, Variant, WorkspaceData } from "./model";

export type Desk = {
  moduleHome:boolean; back:()=>void; orderEntry?:OrderEntry;
  variant:Variant; locale:Locale; screen:Screen; current:Inquiry; list:Inquiry[]; catalog:Catalog; scenario:Scenario|null;
  data:UserData; setData:Dispatch<SetStateAction<UserData>>; error:string; reload:()=>void; focus:SourceFocus; setFocus:(f:SourceFocus)=>void;
  go:(screen:Screen,id?:string,focus?:SourceFocus)=>void; createQuote:(parent:string,name:string,rows:CartRow[],discount?:number,check?:CheckBatch,buyer?:Buyer,order?:OrderDraft)=>DemoQuote|undefined;
  project:Project; workspace:WorkspaceData; openProject:(id:string,screen?:Screen,inquiry?:string)=>void;
  openRoom:(step:RoomStep,project?:string,inquiry?:string)=>void;
  api:<T>(action:string,payload?:Record<string,unknown>,suffix?:string)=>Promise<T>;
  quoteFile:(payload:Record<string,unknown>)=>Promise<Blob>;
  recordSupplierInquiry:(change:(latest:UserData)=>UserData)=>Promise<boolean>;
  refresh:()=>Promise<void>; intake:(mode:"paste"|"excel"|"new",project?:string)=>void;
  addRows:(rows:CartRow[],name:string,project?:string,discount?:number)=>Promise<void>;
  activeQuote:string; openQuote:(id:string)=>void; announce:(message:string)=>void;
};
export const DeskContext=createContext<Desk|null>(null);
export function useDesk(){const desk=useContext(DeskContext);if(!desk)throw new Error("Missing sales workspace");return desk;}
