import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, FolderOpen, FolderPlus } from "lucide-react";
import { useDesk } from "./context";
import { labels, useText } from "./model";
import { LoadingState } from "./LoadingState";
import { StepBack } from "./StepBack";
import { useStepField } from "./stepHistory";

type Entry = "room" | "needs";

export function ProjectLink() {
  const d = useDesk(), t = useText();
  if (d.screen === "order" && d.current && !d.current.projectId) {
    return <span className="lx-project-link" data-current-project=""><FolderOpen size={15}/>{t("Unassigned", "待归属项目", "待歸屬專案", "Sin proyecto")}</span>;
  }
  return <button type="button" className="lx-project-link" data-current-project={d.project.id}
    title={d.project.name} onClick={() => d.openProject(d.project.id)}><FolderOpen size={15}/><span>{t("Project", "所属项目", "所屬專案", "Proyecto")} · {d.project.name}</span></button>;
}

export default function ProjectGate({ entry, suggested, onContinue }: {
  entry: Entry; suggested?: string; onContinue: (projectId: string) => void;
}) {
  const d = useDesk(), t = useText();
  const projects = d.workspace.projects.filter(p => p.name.trim());
  const [mode, setMode] = useState<"existing" | "new">(projects.length ? "existing" : "new");
  const [selected, setSelected] = useStepField("selectedProject", suggested);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const submitting = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const created = useRef<{ name: string; id: string } | null>(null);
  const name = title.trim();
  const canContinue = mode === "new" ? !!name : projects.some(p => p.id === selected);
  async function enter(event: FormEvent) {
    event.preventDefault();
    if (!canContinue || submitting.current) return;
    submitting.current = true; setBusy(true); setError("");
    try {
      let target = selected;
      if (mode === "new") {
        if (created.current?.name !== name) {
          if (projects.some(p => p.name === name)) throw Error(t("This project title already exists.", "该项目标题已存在，可在已有项目中选择。", "此專案標題已存在，可從現有專案選取。", "Ya existe un proyecto con ese título."));
          const { id } = await d.api<{ id: string }>("project", { name });
          created.current = { name, id };
        }
        target = created.current.id;
        await d.refresh();
      }
      if (form.current) {
        setSelected(target);
        onContinue(target);
      }
    } catch (e) { setError((e as Error).message); }
    finally { submitting.current = false; setBusy(false); }
  }
  const room = entry === "room";
  return <div className="lx-room-start" data-project-gate={entry} data-room-project-gate={room || undefined}>
    <header className="lx-room-head"><h1>{t(...labels[entry])}</h1><StepBack/></header>
    <form ref={form} className="lx-project-form" onSubmit={enter}>
      <h2>{t("Choose or create a project", "选择或创建项目", "選擇或建立專案", "Elegir o crear un proyecto")}</h2>
      <p>{room ? t("Your layout and equipment quotation will be saved under this project.", "布局和设备报价将归入这个项目。", "配置與設備報價將歸入這個專案。", "El plano y la cotización de equipos se guardarán en este proyecto.")
        : t("Your purchase request and order will be filed under this project.", "采购需求和订单将归入所选项目。", "採購需求與訂單將歸入所選專案。", "La solicitud y el pedido se guardarán en este proyecto.")}</p>
      <div className="lx-project-modes">
        <button type="button" disabled={busy || !projects.length} aria-pressed={mode === "existing"} onClick={() => { setMode("existing"); setError(""); }}>
          <FolderOpen size={17}/>{t("Existing project", "选择已有项目", "選擇現有專案", "Proyecto existente")}</button>
        <button type="button" data-project-new data-room-new={room || undefined} disabled={busy} aria-pressed={mode === "new"} onClick={() => { setMode("new"); setError(""); }}>
          <FolderPlus size={17}/>{t("New project", "创建新项目", "建立新專案", "Nuevo proyecto")}</button>
      </div>
      {mode === "existing" ? <label>{t("Project", "项目", "專案", "Proyecto")}
        <select data-project-select data-room-project={room || undefined} disabled={busy} required value={selected} onChange={e => setSelected(e.target.value)}>
          <option value="">{t("Select a project…", "请选择项目…", "請選擇專案…", "Selecciona un proyecto…")}</option>
          {projects.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}
        </select></label> : <label>{t("Project title", "项目标题", "專案標題", "Título del proyecto")}
        <input data-project-name data-room-project-title={room || undefined} required maxLength={100} disabled={busy} value={title} onChange={e => { setTitle(e.target.value); setError(""); }}/>
      </label>}
      {error && <p className="lx-form-error" role="alert">{error}</p>}
      <button type="submit" className="lx-dark" data-project-continue data-room-project-next={room || undefined} disabled={busy || !canContinue}>
        {busy ? <LoadingState/> : <>{room ? t("Continue to room & entrance", "下一步：房间与入口", "下一步：房間與入口", "Continuar a sala y entrada")
          : t("Start purchase request", "开始录入", "開始輸入", "Registrar solicitud")}<ArrowRight size={16}/></>}
      </button>
    </form>
  </div>;
}
