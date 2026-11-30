import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { FolderOpen, FolderPlus, X } from "lucide-react";
import { useDesk } from "./context";
import { LoadingState } from "./LoadingState";
import { useText } from "./model";

export type ProjectChoice = { project: string; newProject?: never } | { newProject: string; project?: never };

export function ProjectLink() {
  const d = useDesk(), t = useText();
  if (!d.project.id) {
    if (d.screen !== "order" || !d.current || d.current.projectId) return null;
    return <span className="lx-project-link" data-current-project=""><FolderOpen size={15}/>{t("Unassigned", "待归属项目", "待歸屬專案", "Sin proyecto")}</span>;
  }
  return <button type="button" className="lx-project-link" data-current-project={d.project.id}
    title={d.project.name} onClick={() => d.openProject(d.project.id)}><FolderOpen size={15}/><span>{t("Project", "所属项目", "所屬專案", "Proyecto")} · {d.project.name}</span></button>;
}

export function ProjectPicker({ entry, suggested, confirmLabel, onConfirm, onClose }: {
  entry: "room" | "needs"; suggested?: string; confirmLabel: string; onConfirm: (choice: ProjectChoice) => Promise<void>; onClose: () => void;
}) {
  const d = useDesk(), t = useText();
  const projects = d.workspace.projects.filter(p => p.name.trim());
  const [mode, setMode] = useState<"existing" | "new">(projects.length ? "existing" : "new");
  const [selected, setSelected] = useState(suggested ?? "");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const submitting = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const name = title.trim();
  const valid = mode === "new" ? !!name : projects.some(p => p.id === selected);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!valid || submitting.current) return;
    submitting.current = true; setBusy(true); setError("");
    try {
      if (mode === "new" && projects.some(p => p.name === name))
        throw Error(t("This project title already exists.", "该项目标题已存在，可在已有项目中选择。", "此專案標題已存在，可從現有專案選取。", "Ya existe un proyecto con ese título."));
      await onConfirm(mode === "new" ? {newProject: name} : {project: selected});
    } catch (e) { setError((e as Error).message); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <dialog ref={dialog} className="so-file-dialog so-assign-dialog" data-project-picker={entry} aria-labelledby={heading}
    onCancel={event => {event.preventDefault(); if (!submitting.current) onClose();}}
    onClick={event => {if (event.target === dialog.current && !submitting.current) onClose();}}>
    <form onSubmit={confirm}>
      <header><h2 id={heading}><FolderOpen size={20}/>{t("Choose or create a project", "选择或创建项目", "選擇或建立專案", "Elegir o crear un proyecto")}</h2>
        <button type="button" disabled={busy} aria-label={t("Close","关闭","關閉","Cerrar")} onClick={onClose}><X size={16}/></button></header>
      <div className="lx-project-modes">
        <button type="button" disabled={busy || !projects.length} aria-pressed={mode === "existing"} onClick={() => {setMode("existing"); setError("");}}>
          <FolderOpen size={17}/>{t("Existing project", "选择已有项目", "選擇現有專案", "Proyecto existente")}</button>
        <button type="button" data-project-new data-room-new={entry === "room" || undefined} disabled={busy} aria-pressed={mode === "new"} onClick={() => {setMode("new"); setError("");}}>
          <FolderPlus size={17}/>{t("New project", "创建新项目", "建立新專案", "Nuevo proyecto")}</button>
      </div>
      {mode === "existing" ? <label>{t("Project", "项目", "專案", "Proyecto")}
        <select autoFocus data-project-select data-room-project={entry === "room" || undefined} disabled={busy} required value={selected} onChange={e => {setSelected(e.target.value); setError("");}}>
          <option value="">{t("Select a project…", "请选择项目…", "請選擇專案…", "Selecciona un proyecto…")}</option>
          {projects.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}
        </select></label> : <label>{t("Project title", "项目标题", "專案標題", "Título del proyecto")}
        <input autoFocus data-project-name data-room-project-title={entry === "room" || undefined} required maxLength={100} disabled={busy} value={title} onChange={e => {setTitle(e.target.value); setError("");}}/>
      </label>}
      {error && <p className="lx-form-error" role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={onClose}>{t("Cancel","取消","取消","Cancelar")}</button>
        <button type="submit" className="lx-dark" data-project-continue data-room-project-next={entry === "room" || undefined} disabled={busy || !valid}>
          {busy ? <LoadingState/> : confirmLabel}</button></footer>
    </form>
  </dialog>;
}
