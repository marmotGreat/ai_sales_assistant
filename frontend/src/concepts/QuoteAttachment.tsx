import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, FileText, Paperclip } from "lucide-react";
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
    quoteFile({...request,format:"pdf",preview:true}).then(blob=>{
      if(!active)return;
      url=URL.createObjectURL(blob);setResult({request,url,bytes:blob.size});
    }).catch(e=>{if(active)setError((e as Error).message)});
    return ()=>{active=false;if(url)URL.revokeObjectURL(url)};
  },[quoteFile,request,attempt]);
  const ready=result?.request===request?result:undefined;
  return {request,ready,error,retry:()=>setAttempt(n=>n+1)};
}

export function QuoteAttachment({inquiry,id,draft}:{inquiry:string;id:string;draft?:DemoQuote}) {
  const file=useQuotePdf(inquiry,id,draft);
  return <QuoteAttachmentCard id={id} file={file} showPreview/>;
}

export function QuoteAttachmentCard({id,file,showPreview=false}:{
  id:string;file:ReturnType<typeof useQuotePdf>;showPreview?:boolean;
}) {
  const t=useText(),{quoteFile}=useDesk(),{ready,error,request}=file;
  const [downloading,setDownloading]=useState(false),[downloadError,setDownloadError]=useState("");
  const archived=request?.sent===true;
  async function downloadOriginal(){
    if(!request||downloading)return;
    setDownloading(true);setDownloadError("");
    try{
      const blob=await quoteFile({...request,format:"pdf"});
      const url=URL.createObjectURL(blob),link=document.createElement("a");
      link.href=url;link.download=id+".pdf";document.body.appendChild(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(e){setDownloadError((e as Error).message)}finally{setDownloading(false)}
  }
  return <section className="lx-quote-attachment" data-quote-attachment={id}>
    <h3><Paperclip size={15}/>{t("Attachment","附件","附件","Adjunto")}</h3>
    <div className="lx-file-card"><FileText size={23} aria-hidden="true"/><div className="lx-file-name">
      <b>{id}.pdf</b>{ready?<small>{archived?"PDF":"PDF · "+Math.ceil(ready.bytes/1024)+" KB"}</small>
        :!error&&<LoadingState>{t("Preparing PDF…","正在生成 PDF…","正在產生 PDF…","Preparando PDF…")}</LoadingState>}</div>
      {(ready||archived)&&<div className="lx-file-actions">
        {showPreview&&ready&&<a href={ready.url} target="_blank" rel="noopener noreferrer" data-preview-pdf><ExternalLink size={14}/>{t("Preview","预览","預覽","Ver")}</a>}
        {archived?<button type="button" disabled={downloading} aria-busy={downloading} onClick={()=>void downloadOriginal()} data-download-pdf>
          <Download size={14}/>{t("Download original PDF","下载原始 PDF","下載原始 PDF","Descargar PDF original")}</button>
          :ready&&<a href={ready.url} download={id+".pdf"} data-download-pdf><Download size={14}/>{t("Download PDF","下载 PDF","下載 PDF","Descargar PDF")}</a>}
      </div>}</div>
    {error&&<div role="alert" className="lx-form-error">{error} <button type="button" onClick={file.retry}>{t("Retry","重试","重試","Reintentar")}</button></div>}
    {downloadError&&<div role="alert" className="lx-form-error">{downloadError}</div>}
  </section>;
}
