import { Check } from "lucide-react";
import { labels, useText } from "./model";

type Step = 1 | 2 | 3 | 4 | 5;
export function RoomSteps({current, actions}: {current:Step; actions:Partial<Record<Step,()=>void>>}) {
  const t=useText();
  const names=[t("Room & entrance","房间与入口","房間與入口","Sala y entrada"),
    t("Equipment layout","设备布置","設備配置","Distribución de equipos"),
    t("Material options","选配材质","選配材質","Opciones de material"),t(...labels.verification),
    t("Quotation","报价单","報價單","Cotización")];
  return <nav className="so-steps" data-room-steps aria-label={t(...labels.room)}>{names.map((name,index)=>{
    const step=(index+1) as Step;
    return <button key={step} type="button" data-room-step={step} aria-current={step===current?"step":undefined}
      disabled={step===current || !actions[step]} onClick={actions[step]}><i>{step<current?<Check size={14}/>:step}</i><span>{name}</span></button>;
  })}</nav>;
}
