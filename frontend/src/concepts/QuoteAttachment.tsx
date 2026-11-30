import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, FileText, Mail, Paperclip } from "lucide-react";
import { useDesk } from "./context";
import { useText, type DemoQuote } from "./model";
import { LoadingState } from "./LoadingState";

export function quoteFields(q: DemoQuote) {
  return {id:q.id, title:q.name, created:q.created, discount:q.discount, buyer:q.buyer,
    rows:q.verification ? undefined : q.rows};
}

export function useQuotePdf(inquiry:string|undefined,id:string,draft?:DemoQuote) {
  const {quoteFile}=useDesk();
  const payload=inquiry?JSON.stringify(draft?{inquiry,quote:quoteFields(draft),job:draft.verification?.id}:{inquiry,quote:{id},sent:true}):"";
  const request=useMemo<Record<string,unknown>|undefined>(()=>payload?JSON.parse(payload):undefined,[payload]);
  const [result,setResult]=useState<{request:NonNullable<typeof request>;url:string;bytes:number}>();
  const [error,setError]=useState(""),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    setError("");setResult(undefined);
    if(!request)return;
    let active=true, url="";
    quoteFile({...request,format:"pdf"}).then(blob=>{
      if(!active)return;
      url=URL.createObjectURL(blob);setResult({request,url,bytes:blob.size});
    }).catch(e=>{if(active)setError((e as Error).message)});
    return ()=>{active=false;if(url)URL.revokeObjectURL(url)};
  },[quoteFile,request,attempt]);
  const ready=result?.request===request?result:undefined;
  return {request,ready,error,retry:()=>setAttempt(n=>n+1)};
}

export function QuoteAttachment({inquiry,id,draft,body}:{inquiry:string;id:string;draft?:DemoQuote;body?:string}) {
  const file=useQuotePdf(inquiry,id,draft);
  return <QuoteAttachmentCard id={id} file={file} body={body} showPreview/>;
}

export function QuoteAttachmentCard({id,file,body,recipient,parent,showPreview=false}:{
  id:string;file:ReturnType<typeof useQuotePdf>;body?:string;recipient?:string;parent?:string;showPreview?:boolean;
}) {
  const {quoteFile}=useDesk(),t=useText();
  const {request,ready}=file;
  const [exporting,setExporting]=useState(false),[emailError,setEmailError]=useState("");
  const error=file.error||emailError;
  async function exportEmail(){
    if(exporting||!ready||!request)return;
    setExporting(true);setEmailError("");
    try{
      const blob=await quoteFile({...request,body,to:recipient,parent,format:"eml"});
      const url=URL.createObjectURL(blob),link=document.createElement("a");
      link.href=url;link.download=id+".eml";document.body.appendChild(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1500);
    }catch(e){setEmailError((e as Error).message)}finally{setExporting(false)}
  }
  return <section className="lx-quote-attachment" data-quote-attachment={id}>
    <h3><Paperclip size={15}/>{t("Attachment","附件","附件","Adjunto")}</h3>
    <div className="lx-file-card"><FileText size={23} aria-hidden="true"/><div className="lx-file-name">
      <b>{id}.pdf</b>{ready?<small>PDF · {Math.ceil(ready.bytes/1024)} KB</small>
        :!error&&<LoadingState>{t("Preparing PDF…","正在生成 PDF…","正在產生 PDF…","Preparando PDF…")}</LoadingState>}</div>
      {ready&&<div className="lx-file-actions">
        {showPreview&&<a href={ready.url} target="_blank" rel="noopener noreferrer" data-preview-pdf><ExternalLink size={14}/>{t("Preview","预览","預覽","Ver")}</a>}
        <a href={ready.url} download={id+".pdf"} data-download-pdf><Download size={14}/>{t("Download PDF","下载 PDF","下載 PDF","Descargar PDF")}</a>
      </div>}</div>
    <button type="button" className="lx-export-mail" data-export-eml disabled={!ready||exporting||(body!==undefined&&!body.trim())||recipient===""} onClick={()=>void exportEmail()}>
      <Mail size={14}/>{t("Download email with attachment (.eml)","下载含附件的邮件（.eml）","下載含附件的郵件（.eml）","Descargar correo con adjunto (.eml)")}</button>
    {error&&<div role="alert" className="lx-form-error">{error} {file.error&&<button type="button" onClick={file.retry}>{t("Retry","重试","重試","Reintentar")}</button>}</div>}
  </section>;
}
