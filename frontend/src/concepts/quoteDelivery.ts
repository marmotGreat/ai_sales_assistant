import type { DemoQuote, MailMessage, Text } from "./model";

export function sentQuotation(quote: DemoQuote, message: MailMessage): DemoQuote {
  const snapshot = message.snapshot;
  // A retry can return the version already sent from another tab.
  const matches = !snapshot || (snapshot.discount === quote.discount && snapshot.rows.length === quote.rows.length &&
    snapshot.rows.every(row => quote.rows.some(q => q.product === row.product && q.qty === row.qty && q.unit === row.unit)));
  return {
    ...quote, sent: true, needsCheck: false, sentAt: message.stamp, sentMethod: message.method, outgoing: message.body,
    recipient: snapshot?.recipient ?? quote.recipient, sentLanguage: snapshot?.replyLanguage ?? quote.sentLanguage,
    version: snapshot?.version ?? quote.version, rows: snapshot?.rows ?? quote.rows,
    total: snapshot?.total ?? quote.total, discount: snapshot?.discount ?? quote.discount,
    buyer: snapshot && "buyer" in snapshot ? snapshot.buyer ?? undefined : quote.buyer,
    order: matches ? quote.order : undefined, verification: matches ? quote.verification : undefined,
  };
}

export function quoteDeliveryNotice(t: (...labels: Text) => string, method?: string, recipient?: string) {
  let label;
  if (method === "SMTP") {
    label = t("Quotation sent successfully", "报价单发送成功", "報價單已成功寄出", "Cotización enviada correctamente");
  } else if (method === "quote") {
    label = t("Quotation email simulated", "报价单已模拟发送", "報價單已模擬寄送", "Envío simulado de la cotización");
  } else {
    label = t("Quotation marked as sent", "报价单已标记为已发送", "報價單已標記為已寄出", "Cotización marcada como enviada");
  }
  return recipient ? label + " · " + recipient : label;
}
