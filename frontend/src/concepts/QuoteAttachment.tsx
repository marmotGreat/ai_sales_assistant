import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, FileText, Paperclip } from "lucide-react";
import { useDesk } from "./context";
import { useText, type DemoQuote, type SourceLang } from "./model";
import { LoadingState } from "./LoadingState";

export function quoteFields(q: DemoQuote, replyLanguage?:SourceLang) {
  return {id:q.id, title:q.name, created:q.created, discount:q.discount, buyer:q.buyer, replyLanguage,
    rows:q.verification ? undefined : q.rows};
}

export function useQuotePdf(inquiry:string|undefined,id:string,draft?:DemoQuote,
  {internalPreview,replyLanguage}:{internalPreview?:boolean;replyLanguage?:SourceLang}={}) {
  const {quoteFile}=useDesk();
  const payload=inquiry?JSON.stringify({inquiry, preview:internalPreview,
    ...(draft?{quote:quoteFields(draft,replyLanguage),job:draft.verification?.id}:{quote:{id},sent:true})}):"";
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

export function QuoteAttachment({inquiry,id,draft,replyLanguage}:{
  inquiry:string;id:string;draft?:DemoQuote;replyLanguage?:SourceLang;
}) {
  const t=useText(),{ready,error,retry}=useQuotePdf(inquiry,id,draft,{replyLanguage});
  const archived=!draft;
  return <section className="lx-quote-attachment" data-quote-attachment={id}>
    <h3><Paperclip size={15}/>{t("Attachment","附件","附件","Adjunto")}</h3>
    <div className="lx-file-card"><FileText size={23} aria-hidden="true"/><div className="lx-file-name">
      <b>{id}.pdf</b>{ready?<small>{archived?"PDF":"PDF · "+Math.ceil(ready.bytes/1024)+" KB"}</small>
        :!error&&<LoadingState>{t("Preparing PDF…","正在生成 PDF…","正在產生 PDF…","Preparando PDF…")}</LoadingState>}</div>
      {ready&&<div className="lx-file-actions">
        <a href={ready.url} target="_blank" rel="noopener noreferrer" data-preview-pdf><ExternalLink size={14}/>{t("Preview","预览","預覽","Ver")}</a>
        <a href={ready.url} download={id+".pdf"} data-download-pdf><Download size={14}/>{archived
          ?t("Download original PDF","下载原始 PDF","下載原始 PDF","Descargar PDF original")
          :t("Download PDF","下载 PDF","下載 PDF","Descargar PDF")}</a>
      </div>}</div>
    {error&&<div role="alert" className="lx-form-error">{error} <button type="button" onClick={retry}>{t("Retry","重试","重試","Reintentar")}</button></div>}
  </section>;
}
