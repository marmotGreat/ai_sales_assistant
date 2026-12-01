import {useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction} from "react";
import type {Desk} from "./context";
import type {DemoQuote, SavedRoom, UserData} from "./model";

type Records = Record<string, Record<string, unknown>>;
type Snapshot = {version:number;records:Records};
type Change = {section:string;key:string;before?:unknown;after?:unknown};

function pack(data:UserData):Records {
  return {...data, quotes:Object.fromEntries(data.quotes.map(q=>[q.id,q])),
    layouts:Object.fromEntries(data.layouts.map(r=>[JSON.stringify([r.projectId,r.when,r.name]),r]))};
}
function unpack(records:Records):UserData {
  return {confirmed:{},history:{},stock:{},...records,
    quotes:(Object.values(records.quotes??{}) as DemoQuote[]).sort((a,b)=>b.created-a.created),
    layouts:(Object.values(records.layouts??{}) as SavedRoom[]).sort((a,b)=>b.when-a.when)} as UserData;
}
export function withSharedRecords(samples: UserData, published: Records): UserData {
  const merged = pack(samples);
  for (const [section, entries] of Object.entries(published)) {
    merged[section] = {...merged[section], ...entries};
  }
  return unpack(merged);
}
function changes(from:Records,to:Records):Change[] {
  const result:Change[]=[];
  for(const section of new Set([...Object.keys(from),...Object.keys(to)])){
    const left=from[section]??{},right=to[section]??{};
    for(const key of new Set([...Object.keys(left),...Object.keys(right)])){
      if(left[key]!==right[key] && JSON.stringify(left[key])!==JSON.stringify(right[key]))
        result.push({section,key,before:left[key],after:right[key]});
    }
  }
  return result;
}
function apply(records:Records,edits:Change[]):Records {
  const next={...records};
  for(const {section,key,after} of edits){
    if(!next[section]||next[section]===records[section])next[section]={...next[section]};
    if(after===undefined)delete next[section][key];else next[section][key]=after;
  }
  return next;
}

export function useServerRecords(data:UserData,setData:Dispatch<SetStateAction<UserData>>,api:Desk["api"],remoteVersion?:number){
  const base=useRef<Snapshot>(),storageKey=useRef(""),latest=useRef(data),busy=useRef(false);
  const [error,setError]=useState(""),[conflict,setConflict]=useState(false),[tick,retry]=useState(0);
  const mounted=useRef(true);
  latest.current=data;
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[]);

  const boot=useCallback(async(scope:string)=>{
    const snapshot=await api<Snapshot>("desk-records");
    const key="lx-pending-records-"+scope;
    let edits:Change[]=[];
    try{edits=JSON.parse(sessionStorage.getItem(key)||"[]")}catch{}
    const overlap=edits.some(c=>{
      const actual=snapshot.records[c.section]?.[c.key];
      return JSON.stringify(actual)!==JSON.stringify(c.before)&&JSON.stringify(actual)!==JSON.stringify(c.after);
    });
    storageKey.current=key;base.current=snapshot;
    setConflict(overlap);
    return unpack(apply(snapshot.records,edits));
  },[api]);

  useEffect(()=>{
    const saved=base.current;
    if(!saved||remoteVersion===undefined)return;
    const current=pack(data),edits=changes(saved.records,current);
    if(conflict)return;
    if(edits.length)sessionStorage.setItem(storageKey.current,JSON.stringify(edits));
    else sessionStorage.removeItem(storageKey.current);
    if(busy.current||(!edits.length&&remoteVersion<=saved.version))return;
    busy.current=true;
    void (async()=>{
      try{
        const next=await api<Snapshot>("desk-records",edits.length?{changes:edits}:undefined);
        if(!mounted.current)return;
        const during=changes(current,pack(latest.current));
        base.current=next;setError("");setData(unpack(apply(next.records,during)));
      }catch(e){
        if(!mounted.current)return;
        setError((e as Error).message);
        if((e as {status?:number}).status===409)setConflict(true);
      }finally{busy.current=false}
    })();
  },[api,data,remoteVersion,conflict,setData,tick]);

  useEffect(()=>{
    if(!error||conflict)return;
    const timer=window.setTimeout(()=>retry(i=>i+1),5000);
    return ()=>clearTimeout(timer);
  },[error,conflict,tick]);

  async function resolve(keepLocal:boolean){
    if(busy.current||!base.current)return;
    busy.current=true;
    try{
      const pending=changes(base.current.records,pack(latest.current));
      const fresh=await api<Snapshot>("desk-records");
      base.current=fresh;setConflict(false);setError("");
      setData(unpack(keepLocal?apply(fresh.records,pending):fresh.records));
    }catch(e){setError((e as Error).message)}finally{busy.current=false}
  }
  return {boot,conflict,error,resolve};
}
