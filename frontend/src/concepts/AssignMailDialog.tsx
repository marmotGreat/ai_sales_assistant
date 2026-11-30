import { useEffect, useRef, useState, type FormEvent } from "react";
import { FolderOpen, Mail, X } from "lucide-react";
import { useDesk } from "./context";
import { useText, type Inquiry } from "./model";

export function AssignMailDialog({ mail, onClose, onAssigned }: {
  mail: Inquiry; onClose: () => void; onAssigned: (project: string) => void;
}) {
  const d = useDesk(), t = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  const projects = d.workspace.projects;
  const [choice, setChoice] = useState(projects.length ? "" : "new");
  const [title, setTitle] = useState(""), [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const filed = d.workspace.assignments[mail.id];
  const name = title.trim();
  const valid = filed || (choice === "new" ? name : projects.some(p => p.id === choice));

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || locked.current) return;
    if (filed) { onAssigned(filed); return; }
    if (choice === "new" && projects.some(p => p.name === name)) {
      setError(t("This project already exists. Select it from the list.", "这个项目已存在，请从列表中选择。", "這個專案已存在，請從清單中選擇。", "Este proyecto ya existe. Selecciónalo de la lista."));
      return;
    }
    locked.current = true;
    setBusy(true); setError("");
    try {
      const result = await d.api<{project: string}>("assign", {
        inquiry: mail.id, ...(choice === "new" ? {newProject: name} : {project: choice}),
      });
      await d.refresh();
      if (dialog.current?.open) onAssigned(result.project || choice);
    } catch (e) {
      setError((e as Error).message);
      await d.refresh().catch(() => {});
    } finally { locked.current = false; setBusy(false); }
  }

  return <dialog ref={dialog} className="so-file-dialog so-assign-dialog" data-assign-mail={mail.id}
    aria-labelledby="assign-mail-title" onCancel={e => { if (locked.current) e.preventDefault(); else onClose(); }}
    onClick={e => { if (e.target === dialog.current && !locked.current) onClose(); }}>
    <form onSubmit={submit}>
      <header><h2 id="assign-mail-title"><FolderOpen size={21}/>{t("Assign email to a project", "选择邮件所属项目", "選擇郵件所屬專案", "Asignar correo a un proyecto")}</h2>
        <button type="button" disabled={busy} aria-label={t("Close", "关闭", "關閉", "Cerrar")} onClick={onClose}><X size={17}/></button></header>
      <div className="so-assign-mail"><Mail size={17}/><div><b>{mail.subject}</b><small>{mail.sender}</small></div></div>
      {filed ? <p>{t("Filed under", "已归入", "已歸入", "Asignado a")} {projects.find(p => p.id === filed)?.name}</p> :
        <><label>{t("Project", "所属项目", "所屬專案", "Proyecto")}
          <select data-assign-project autoFocus required value={choice} disabled={busy} onChange={e => { setChoice(e.target.value); setError(""); }}>
            <option value="">{t("Select a project…", "请选择项目…", "請選擇專案…", "Selecciona un proyecto…")}</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="new">{t("Create a new project…", "创建新项目…", "建立新專案…", "Crear un proyecto…")}</option>
          </select></label>
          {choice === "new" && <label>{t("Project name", "项目名称", "專案名稱", "Nombre del proyecto")}
            <input required data-project-name maxLength={100} value={title} disabled={busy} onChange={e => { setTitle(e.target.value); setError(""); }}/></label>}</>}
      {error && <p className="lx-form-error" role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={onClose}>{t("Cancel", "取消", "取消", "Cancelar")}</button>
        <button type="submit" className="lx-dark" data-assign disabled={!valid || busy}>{busy ? t("Saving…", "正在保存…", "正在儲存…", "Guardando…")
          : filed ? t("Continue to options", "进入选配", "進入選配", "Continuar a las opciones")
          : choice === "new" ? t("Create and assign", "创建并归入", "建立並歸入", "Crear y asignar")
          : t("Assign to project", "确认归入", "確認歸入", "Asignar al proyecto")}</button></footer>
    </form>
  </dialog>;
}
