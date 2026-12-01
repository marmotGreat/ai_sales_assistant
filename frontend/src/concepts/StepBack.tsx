import { ArrowLeft } from "lucide-react";
import { useDesk } from "./context";
import { useText } from "./model";

export function StepBack({ className }: { className?: string }) {
  const { back, moduleHome, orderEntry } = useDesk(), t = useText();
  if (moduleHome || orderEntry === "room" || orderEntry === "needs") return null;
  return <button type="button" className={className} data-step-back onClick={back}>
    <ArrowLeft size={15}/>{t("Back", "返回上一步", "返回上一步", "Volver al paso anterior")}
  </button>;
}
