import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Mail, X } from "lucide-react";
import { useDesk } from "./context";
import { useText } from "./model";

export function CompanyMailbox({close}:{close:()=>void}) {
  const d=useDesk(), t=useText(), dialog=useRef<HTMLDialogElement>(null), title=useId();
  const [security,setSecurity]=useState("tls"),[port,setPort]=useState("465");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),lock=useRef(false);
  const sender=d.workspace.supplierSender;
  useEffect(()=>{const el=dialog.current;el?.showModal();return ()=>el?.close();},[]);
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    await update({address:String(fields.get("address")).trim(),username:String(fields.get("username")).trim(),
      host:String(fields.get("host")).trim(),port:Number(port),security,password:fields.get("password")});
  }
  async function update(payload:Record<string,unknown>) {
    if(lock.current)return;
    lock.current=true;setBusy(true);setError("");
    try {
      await d.api("supplier-mailbox",payload);
      await d.refresh();
      d.announce(payload.disconnect?t("Mailbox disconnected","发件邮箱已断开","寄件信箱已中斷","Correo desconectado")
        :t("Company mailbox connected","公司邮箱已连接","公司信箱已連接","Correo corporativo conectado"));
      close();
    }catch(e){setError((e as Error).message);}
    finally{lock.current=false;setBusy(false);}
  }
  return <dialog ref={dialog} className="lx-company-mailbox" data-company-mailbox aria-labelledby={title}
    onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <header><h2 id={title}><Mail size={18}/>{t("Company sending mailbox","公司发件邮箱","公司寄件信箱","Correo corporativo de envío")}</h2>
      <button type="button" disabled={busy} aria-label={t("Close","关闭","關閉","Cerrar")} onClick={close}><X size={16}/></button></header>
    {sender&&<div className="lx-mailbox-account"><span>{t("Connected","已连接","已連接","Conectado")} · {sender}</span>
      <button type="button" data-disconnect-smtp disabled={busy} onClick={()=>void update({disconnect:true})}>{t("Disconnect","断开连接","中斷連接","Desconectar")}</button></div>}
    {d.scenario?.inbox?.address&&!sender&&<button type="button" disabled={busy} onClick={()=>void update({configured163:true})}>
      {t("Connect 163 for sending","启用 163 发件","啟用 163 寄件","Conectar 163 para enviar")} · {d.scenario.inbox.address}</button>}
    <form onSubmit={save}><fieldset disabled={busy}>
      <label>{t("Company email","公司邮箱地址","公司信箱地址","Dirección de empresa")}<input data-smtp-address name="address" type="email" autoComplete="email" required maxLength={254} defaultValue={sender||""}/></label>
      <label>{t("SMTP server","SMTP 服务器","SMTP 伺服器","Servidor SMTP")}<input data-smtp-host name="host" required maxLength={253} placeholder="smtp.company.com" autoCapitalize="none" spellCheck={false}/></label>
      <div className="lx-mailbox-transport"><label>{t("Encryption","加密方式","加密方式","Cifrado")}<select data-smtp-security value={security} onChange={e=>{
        setSecurity(e.target.value);setPort(e.target.value==="tls"?"465":"587");
      }}><option value="tls">SSL/TLS</option><option value="starttls">STARTTLS</option></select></label>
      <label>{t("Port","端口","連接埠","Puerto")}<input data-smtp-port type="number" required min={1} max={65535} value={port} onChange={e=>setPort(e.target.value)}/></label></div>
      <label>{t("SMTP login (defaults to email address)","SMTP 登录名（默认同邮箱）","SMTP 登入名稱（預設同信箱）","Usuario SMTP (por defecto el correo)")}<input name="username" autoComplete="username" maxLength={254}/></label>
      <label>{t("SMTP password or app password","SMTP 密码或邮箱授权码","SMTP 密碼或信箱授權碼","Contraseña SMTP o de aplicación")}<input data-smtp-password name="password" type="password" required maxLength={2048} autoComplete="off"/></label>
      <small>{t("The local service keeps the credentials in memory until you disconnect or restart it.","授权信息仅保存在本机服务内存中，断开连接或重启服务后需重新连接。","授權資訊僅保存在本機服務記憶體中，中斷連接或重啟服務後需重新連接。","Las credenciales se conservan en memoria hasta desconectar o reiniciar el servicio.")}</small>
    </fieldset>
    {error&&<p role="alert" className="lx-form-error">{error}</p>}
    <div className="lx-supplier-actions"><button type="button" disabled={busy} onClick={close}>{t("Cancel","取消","取消","Cancelar")}</button>
      <button type="submit" className="lx-dark" data-connect-smtp disabled={busy}>{busy?t("Connecting…","正在连接…","正在連接…","Conectando…"):t("Connect mailbox","连接公司邮箱","連接公司信箱","Conectar correo")}</button></div></form>
  </dialog>;
}
