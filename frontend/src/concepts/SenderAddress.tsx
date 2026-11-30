import { useText } from "./model";

export function SenderAddress({address}:{address?:string}) {
  const t=useText();
  return <span data-mail-sender>{address||t("Preset sending mailbox unavailable","预设发件邮箱暂不可用",
    "預設寄件信箱暫不可用","El correo de envío predefinido no está disponible")}</span>;
}
