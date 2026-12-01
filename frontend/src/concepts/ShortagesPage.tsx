import { useMemo, useState } from "react";
import { ArrowUpRight, Mail, Search } from "lucide-react";
import { useDesk } from "./context";
import { labels, useText, type Text } from "./model";
import { dateInShanghai, DAY, inShortagePeriod, matchesShortageFilter, shortageRoute, type ShortageFilter, type ShortagePeriod, type ShortageRow } from "./shortages";
import { latestSupplierAvailability } from "./supplierMail";
import { useShortages } from "./useShortages";

const filters:Record<ShortageFilter,Text>={
  all:["Shortage entries","缺货条目","缺貨項目","Faltantes"],
  unasked:["To inquire","待询货","待詢貨","Por consultar"],
  waiting:["Awaiting reply","待回复","待回覆","Sin respuesta"],
  replied:["Supplier replied","已回复","已回覆","Con respuesta"],
  closed:["Closed","已关闭","已關閉","Cerrados"],
};
const periods:Record<ShortagePeriod,Text>={
  today:["Today","今天","今天","Hoy"],week:["Last 7 days","近 7 天","近 7 天","Últimos 7 días"],
  month:["Last 30 days","近 30 天","近 30 天","Últimos 30 días"],history:["Closed days","已关闭的日期","已關閉的日期","Días cerrados"],
};
const totals:ShortageFilter[]=["all","unasked","waiting","replied"];

function Counts({rows,today,loaded,active,pick}:{rows:ShortageRow[];today:number;loaded:boolean;active?:ShortageFilter;pick:(f:ShortageFilter)=>void}) {
  const t=useText();
  return <div className="lx-shortage-counts">{totals.map(f=><button key={f} type="button" data-shortage-count={f} aria-pressed={active===undefined?undefined:active===f}
    onClick={()=>pick(f)}><span>{t(...filters[f])}<ArrowUpRight size={13}/></span><strong>{loaded?rows.filter(r=>matchesShortageFilter(r,today,f)).length:"…"}</strong></button>)}</div>;
}

export function DashboardShortages({days}:{days:number}) {
  const d=useDesk(),t=useText(),{rows,today,loaded,error}=useShortages();
  const period=days===30?"month":days===7?"week":"today";
  const scoped=rows.filter(r=>inShortagePeriod(r,today,period)),closed=scoped.filter(r=>r.day<today).length;
  return <section className="lx-db-panel lx-shortage-overview" data-dashboard-shortages><div className="lx-db-title"><h2>{t(...labels.shortages)}</h2>
    <button type="button" onClick={()=>d.go("shortages",period+".all")}>{t(...periods[period])}<ArrowUpRight size={14}/></button></div>
    <Counts rows={scoped} today={today} loaded={loaded} pick={f=>d.go("shortages",period+"."+f)}/>
    <div className="lx-shortage-footer"><small>{t("One entry per manufacturer and model each day. Past days show status at closing.","同一厂家、同一型号每天计一条。历史按关闭时的状态统计。","同一廠家、同一型號每天計一筆。歷史依關閉時的狀態統計。","Una entrada diaria por fabricante y modelo. Los días anteriores muestran el estado al cierre.")}</small>
      <button type="button" data-dashboard-closed onClick={()=>d.go("shortages",period+".closed")}>{t(...filters.closed)} {loaded?closed:"…"}<ArrowUpRight size={12}/></button></div>
    {error&&<p role="alert">{error}</p>}
  </section>;
}

function ShortageTable({rows,closed}:{rows:ShortageRow[];closed:boolean}) {
  const d=useDesk(),t=useText();
  const missing=t("Not specified","待确认","待確認","Sin confirmar");
  return <div className="lx-supply-table-wrap" tabIndex={0} role="region" aria-label={t("Shortages by model","逐型号缺货明细","逐型號缺貨明細","Faltantes por modelo")}><table className="lx-supply-table lx-shortage-register-table">
    <thead><tr>{[t("Model","型号","型號","Modelo"),t("Manufacturer","厂家","廠家","Fabricante"),t("Order shortages","订单缺口","訂單缺口","Faltante por pedido"),
      t("Available","厂家可供","廠家可供","Disponible"),t("Earliest shipment","最早发货","最早出貨","Primer envío"),t("Estimated arrival","预计到货","預計到貨","Entrega estimada"),
      t("Inquiry status","询货状态","詢貨狀態","Estado"),t("Source","来源","來源","Origen")].map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map(r=>{
      const orders=[...r.orders.values()], answered=r.stage==="replied";
      const previous=!closed?latestSupplierAvailability(d.data.supplierThreads??{},r.product,r.manufacturer?.id):undefined;
      const openOrder=(p:string,i:string)=>d.openProject(p,d.variant==="queue"?(closed?"order":"verification"):"project",i);
      const gaps=orders.map(o=>o.needed-o.onHand);
      const gapRange=Math.min(...gaps)===Math.max(...gaps)?String(gaps[0]):Math.min(...gaps)+"–"+Math.max(...gaps);
      return <tr key={r.key} data-shortage-row={r.product} data-shortage-stage={r.stage}><th scope="row">{r.product}</th>
        <td>{r.manufacturer?.name??missing}{r.manufacturer&&<small>{r.manufacturer.id}{r.tentative?" · "+missing:""}</small>}</td>
        <td>{orders.length===1?gaps[0]:<details><summary>{gapRange} <small>{orders.length} {t("orders","笔订单","筆訂單","pedidos")}</small></summary>{orders.map(o=><button type="button" key={o.inquiry} onClick={()=>openOrder(o.project,o.inquiry)}>{o.inquiry} · {o.needed-o.onHand}<ArrowUpRight size={11}/></button>)}</details>}</td>
        <td>{r.available??previous?.answer.available??(answered?missing:"—")}</td><td>{r.ship||(answered?missing:"—")}</td><td>{r.eta||previous?.answer.eta||(answered?missing:"—")}{previous?.answer.availableOn&&<small>{t("Expected availability","预计有货","預計有貨","Disponibilidad prevista")} {previous.answer.availableOn}</small>}{previous&&<small>{previous.name}</small>}</td>
        <td><span className={"lx-shortage-state "+r.stage}>{r.unmatched?t("Reply needs matching","已收信 · 待核对型号","已收信 · 待核對型號","Respuesta por asociar"):t(...filters[r.stage])}</span>{r.updated>0&&<small>{dateInShanghai(r.updated,d.locale,{hour:"2-digit",minute:"2-digit",hour12:false})}</small>}</td>
        <td>{r.threadId&&<button type="button" data-shortage-source onClick={()=>d.go("suppliers",r.threadId)}>{answered?t("View reply","查看回信","查看回信","Ver respuesta"):t("View inquiry","查看询货","查看詢貨","Ver consulta")}<ArrowUpRight size={12}/></button>}
          {closed&&orders.length===1&&!r.threadId&&<button type="button" onClick={()=>openOrder(orders[0].project,orders[0].inquiry)}>{t("Source order","来源订单","來源訂單","Pedido")}<ArrowUpRight size={12}/></button>}
          {!closed&&orders.length===1&&!r.threadId&&<button type="button" onClick={()=>openOrder(orders[0].project,orders[0].inquiry)}>{t("Open order","去询货","去詢貨","Abrir pedido")}<ArrowUpRight size={12}/></button>}</td>
      </tr>;
    })}</tbody></table></div>;
}

export function ShortagesPage({route}:{route:string}) {
  const d=useDesk(),t=useText(),{rows,today,loaded,error}=useShortages();
  const [period,filter]=shortageRoute(route),[query,setQuery]=useState("");
  const scoped=useMemo(()=>rows.filter(r=>inShortagePeriod(r,today,period)),[rows,today,period]);
  const search=query.trim().toLowerCase();
  const groups=new Map<number,ShortageRow[]>();
  for(const row of scoped){
    if(!matchesShortageFilter(row,today,filter)||!([row.product,row.manufacturer?.name,row.manufacturer?.id].some(s=>s?.toLowerCase().includes(search))))continue;
    if(!groups.has(row.day))groups.set(row.day,[]);
    groups.get(row.day)!.push(row);
  }
  return <div className="so-page lx-shortages-page" data-shortages-page>
    <div className="lx-page-head"><div><h1>{t(...labels.shortages)}</h1><p>{t("Supplier replies are reused for the day. Each day closes at midnight Shanghai time.","当天按厂家和型号汇总，已回复的型号沿用答复。每天 00:00（上海时间）关闭上一日记录。","當天依廠家和型號彙總，已回覆的型號沿用答覆。每天 00:00（上海時間）關閉上一日紀錄。","Las respuestas se reutilizan durante el día. Cada día cierra a las 00:00 de Shanghái.")}</p></div>
      <button type="button" onClick={()=>d.go("suppliers")}><Mail size={15}/>{t(...labels.suppliers)}</button></div>
    <div className="lx-supply-toolbar"><label>{t("Period","日期范围","日期範圍","Período")} <select data-shortage-period value={period} onChange={e=>d.go("shortages",e.target.value+".all")}>{(Object.keys(periods) as ShortagePeriod[]).map(p=><option value={p} key={p}>{t(...periods[p])}</option>)}</select></label>
      <label className="lx-search"><Search size={14}/><input type="search" aria-label={t("Search model or manufacturer","搜索型号或厂家","搜尋型號或廠家","Buscar modelo o fabricante")} value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Model or manufacturer","型号或厂家","型號或廠家","Modelo o fabricante")}/></label></div>
    <Counts rows={scoped} today={today} loaded={loaded} active={filter} pick={f=>d.go("shortages",period+"."+f)}/>
    {filter==="closed"&&<p>{t("Closed entries","已关闭条目","已關閉項目","Entradas cerradas")} <button onClick={()=>d.go("shortages",period+".all")}>{t("Show all","显示全部","顯示全部","Ver todas")}</button></p>}
    {error&&<p role="alert">{error}</p>}
    {[...groups].map(([day,items])=><section className="lx-shortage-day" key={day} data-shortage-day={day} data-closed={day<today}><header><h2>{dateInShanghai(day,d.locale,{year:"numeric",month:"2-digit",day:"2-digit"})}</h2>
      <span>{day<today?t("Closed","已关闭","已關閉","Cerrado"):t("Open today","今日进行中","今日進行中","Abierto hoy")} · {dateInShanghai(day+DAY,d.locale,{month:"2-digit",day:"2-digit"})} 00:00</span></header><ShortageTable rows={items} closed={day<today}/></section>)}
    {loaded&&!error&&!groups.size&&<p className="lx-shortage-empty">{search||filter!=="all"?t("No matching shortage entries.","没有符合条件的缺货记录。","沒有符合條件的缺貨紀錄。","No hay coincidencias."):t("No shortage recorded for this period.","这段时间没有已核验的缺货记录。","這段期間沒有已核驗的缺貨紀錄。","No hay faltantes verificados en este período.")}</p>}
  </div>;
}
