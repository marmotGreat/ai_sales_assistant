import { useState } from "react";
import type { Locale, RoomStep, Screen, Variant } from "./model";

export function orderEntry(value: string | null | undefined) {
  if(value==="tasks" || value==="needs" || value==="room" || value==="suppliers") return value;
}
export type OrderEntry = NonNullable<ReturnType<typeof orderEntry>>;
export type Route = { variant: Variant | null; screen: Screen; locale: Locale; id: string; quote: string; pid: string; roomStep: RoomStep; entry?:OrderEntry; mail?:string; compose?:boolean };

export function isModuleHome(route: Route) {
  switch (route.screen) {
    case "home": case "projects": case "dashboard": case "logs": return true;
    case "suppliers": return !route.id;
    case "quotes": return !route.quote && !route.pid;
    case "needs": return !route.pid && !route.id;
    case "tasks": return !route.pid && !route.mail && !route.id;
    case "room": return route.roomStep === "project" && !route.pid && !route.id;
    default: return false;
  }
}

export function isOrderStep(route: Route) {
  return route.screen==="order" || route.screen==="options" || route.screen==="verification" || (route.screen==="quotes" && !!route.quote && !!route.compose);
}

export function routeSearch(route: Route) {
  const p = new URLSearchParams();
  if (route.variant) p.set("view", route.variant); else p.set("compare", "1");
  if (route.locale !== "en") p.set("lang", route.locale);
  if (route.screen !== "home") {
    p.set("screen", route.screen);
    if (route.id) p.set(route.screen === "tasks" ? "status" : "id", route.id);
  }
  if (["project", "tasks", "room", "quotes", "catalog", "order", "options", "verification", "needs", "inbox"].includes(route.screen) && route.pid) p.set("project", route.pid);
  if (route.screen === "quotes" && route.quote) p.set("quote", route.quote);
  if ((route.screen === "tasks" || route.screen === "order") && route.mail) p.set("mail",route.mail);
  if (isOrderStep(route) && route.entry) p.set("entry",route.entry);
  if (route.screen === "room" && route.roomStep !== "project") p.set("step", route.roomStep);
  return "?" + p.toString();
}

export function stepDepth(): number {
  const depth = history.state?.lxDeskDepth;
  return Number.isSafeInteger(depth) && depth >= 0 ? depth : 0;
}

export function sameStep(a: Route, b: Route) {
  if (a.variant !== b.variant || a.screen !== b.screen) return false;
  if (a.screen === "tasks") return a.pid === b.pid && a.mail === b.mail;
  if (a.screen === "quotes") {
    if (!a.quote && !b.quote) return true;
    if (!!a.compose !== !!b.compose) return false;
  }
  if (a.screen === "shortages") return true;
  return routeSearch({ ...a, locale: b.locale }) === routeSearch(b);
}

// A bookmarked step has no preceding workspace entry. Follow its workflow one level at a time.
export function previousStep(r: Route, hasFloorPlan: boolean): Partial<Route> {
  if (r.screen === "tasks" && r.mail) return {screen:"tasks", mail:undefined};
  if (r.screen === "order" && r.mail) return {screen:"order", mail:undefined};
  if (r.screen === "room") {
    if (r.roomStep === "layout") return { roomStep: "setup" };
    if (r.roomStep === "setup") return { roomStep: "project", id: "" };
  }
  if (r.screen === "options") return hasFloorPlan ? { screen: "room", roomStep: "layout" } : { screen: "order" };
  if (r.screen === "verification") return { screen: "options" };
  if (r.screen === "quotes" && r.quote) return r.compose ? { screen: "verification", quote: "" } : { quote: "", id: "" };
  if (r.screen === "order") return r.entry==="needs" ? {screen:"needs", id:""} : { screen: "tasks", id: "pending" };
  if ((r.screen === "tasks" || r.screen === "needs") && r.pid) return { pid: "" };
  if ((r.screen === "room" || r.screen === "quotes") && r.pid) return { screen: "project", id: "", quote: "" };
  if (r.screen === "project") return { screen: "projects", pid: "", id: "" };
  if ((r.screen === "inbox" || r.screen === "suppliers") && r.id) return { id: "" };
  return { screen: "home", pid: "", id: "", quote: "", roomStep: "project" };
}

// Store a list filter or project selection with this visit, so another visit has its own value.
export function useStepField(name: string, initial = ""): [string, (value: string) => void] {
  const [value, setValue] = useState<string>(() => history.state?.lxDeskFields?.[name] ?? initial);
  function change(next: string) {
    setValue(next);
    history.replaceState({ ...history.state, lxDeskFields: { ...history.state?.lxDeskFields, [name]: next } }, "");
  }
  return [value, change];
}
