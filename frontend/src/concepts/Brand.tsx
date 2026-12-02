export function Brand({ wordmark = "Sales Agent" }: { wordmark?: string }) {
  return <span className="lx-brand"><img src="/nineclaw-logo.webp" alt="NineClaw" width="36" height="36"/>
    <b>AI<span> {wordmark}</span></b></span>;
}
