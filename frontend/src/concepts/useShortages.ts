import { useEffect, useMemo, useState } from "react";
import { useDesk } from "./context";
import { businessDay, DAY, shortageRows, type ShortageCheck } from "./shortages";

export function useBusinessDay() {
  const [today,setToday]=useState(()=>businessDay(Date.now()));
  useEffect(()=>{
    let timer:number;
    function tick(){
      window.clearTimeout(timer);
      const now=Date.now(),day=businessDay(now);
      setToday(day);timer=window.setTimeout(tick,day+DAY-now);
    }
    tick();window.addEventListener("focus",tick);document.addEventListener("visibilitychange",tick);
    return ()=>{clearTimeout(timer);window.removeEventListener("focus",tick);document.removeEventListener("visibilitychange",tick);};
  },[]);
  return today;
}

export function useShortages() {
  const d=useDesk(),today=useBusinessDay(),[checks,setChecks]=useState<ShortageCheck[]>([]);
  const [loaded,setLoaded]=useState(false),[error,setError]=useState("");
  useEffect(()=>{
    let active=true,timer:number;
    async function read(){
      try{
        const result=await d.api<{checks:ShortageCheck[]}>("shortages");
        if(active){setChecks(result.checks);setLoaded(true);setError("");}
      }catch(e){if(active)setError((e as Error).message);}
      if(active)timer=window.setTimeout(read,4500);
    }
    void read();return ()=>{active=false;clearTimeout(timer);};
  },[d.api,today]);
  const rows=useMemo(()=>shortageRows(checks,d.data.supplierThreads??{},d.workspace,today),[checks,d.data.supplierThreads,d.workspace,today]);
  return {rows,today,loaded,error};
}
