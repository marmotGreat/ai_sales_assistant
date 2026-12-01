import { useEffect, useRef } from "react";
import { useDesk } from "./context";
import { demoVideoLabel, labels, useText, type Screen } from "./model";

const destinations = ["home", "projects", "tasks", "room", "needs", "suppliers", "quotes", "dashboard", "logs", "video"] as const;

function sectionFor(screen: Screen): typeof destinations[number] {
  switch (screen) {
    case "project":
      return "projects";
    case "inbox":
    case "review":
    case "order":
      return "tasks";
    case "options":
      return "needs";
    case "verification":
    case "shortages":
    case "catalog":
      return "suppliers";
    default:
      return screen;
  }
}

export function WorkspaceNavigation({ videoOpen, openVideo }: { videoOpen: boolean; openVideo: () => void }) {
  const d = useDesk(), t = useText();
  const navRef = useRef<HTMLElement>(null);
  const section = d.screen === "quotes" && d.orderEntry === "needs"
    ? "quotes"
    : d.orderEntry ?? (d.screen === "options" && d.current?.floorPlan ? "room" : sectionFor(d.screen));
  const active = videoOpen ? "video" : section;

  useEffect(() => {
    const nav = navRef.current;
    const item = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !item) return;
    const reveal = () => {
      const left = item.offsetLeft, right = left + item.offsetWidth;
      if (left < nav.scrollLeft) nav.scrollLeft = left;
      else if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [active, d.locale]);

  return <nav ref={navRef} className="lx-workspace-nav" aria-label={t("Main navigation", "主导航", "主導覽", "Navegación principal")}>
    {destinations.map(screen => <button key={screen} type="button" className="lx-nav-item"
      aria-current={screen === active ? "page" : undefined}
      {...{ [`data-open-${screen}`]: true }} onClick={() => screen === "video" ? openVideo() : d.go(screen)}>
      {t(...(screen === "video" ? demoVideoLabel : labels[screen]))}
    </button>)}
  </nav>;
}
