import { ArrowLeft } from "lucide-react";
import { useDesk } from "./context";
import { useText } from "./model";

export function StepBack({ className, room = false }: { className?: string; room?: boolean }) {
  const { back, moduleHome } = useDesk(), t = useText();
  if (moduleHome) return null;
  return <button type="button" className={className} data-step-back data-room-back={room || undefined} onClick={back}>
    <ArrowLeft size={15}/>{t("Back", "返回上一步", "返回上一步", "Volver al paso anterior")}
  </button>;
}
