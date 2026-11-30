"use strict";
const copy = {
  en: {
    home:"Quote Assistant", language:"Language", title:"163 mail pilot", intro:"Try an example or paste an incoming message. The service identifies the request and shows the words behind its decision.",
    message:"Incoming message", examples:"Examples", from:"From", to:"To", subject:"Subject", body:"Body, including quoted history", method:"Method", rules:"Service rules", classify:"Classify",
    login:"Sign in to try your own email", username:"Quote Assistant username", password:"Quote Assistant password", signIn:"Sign in", create:"Create a Quote Assistant account",
    result:"Classification", custom:"Your own message", entry:"Classify the message to see a result.", bodyRef:"Evidence in this reply", subjectRef:"Evidence in the subject", sourceLabel:"Method",
    gptOff:"Service rules are available. The service operator can enable the GPT option with the company's API configuration.", gptOn:"Choosing GPT sends the headers and the new message text to the configured company API.",
    busy:"Classifying…", empty:"Enter a subject or a body.", error:"Could not process the request. Try again.", denied:"Sign in with your Quote Assistant account.", authError:"Check your Quote Assistant username and password.", modelError:"The GPT API is unavailable. Check the service configuration or select the rules.", signed:"Signed in",
    kinds:{inquiry:"New quote request",revision:"Revise an existing quote",other:"No quote needed",review:"Needs review"},
    why:{ask:"The sender asks us for pricing.",change:"The sender asks us to revise pricing or quantities.",offer:"The sender is supplying their own quotation.",order:"The sender is discussing an existing order or shipment.",ack:"This reply only acknowledges receipt.",decline:"The sender explicitly says a quote is unnecessary.",attachment:"The attached file may contain the request.",stock:"Stock or lead time alone leaves the requested action unclear.",subject:"The subject alone cannot establish the sender's current request.",unclear:"The text does not establish a clear pricing request."},
    cases:{ask:"English · new inquiry",change:"Same subject · change the quantity",ack:"Same subject · acknowledgement",offer:"Supplier sends a quotation",attachment:"See attachment",spanish:"Spanish · neutral subject",stock:"Traditional Chinese · stock question"},
  },
  "zh-CN": {
    home:"报价助手",language:"语言",title:"163 邮件识别试点",intro:"选择样例，或粘贴一封来信。服务会给出分类，并标出判断所依据的原句。",
    message:"收到的邮件",examples:"对照样例",from:"发件人",to:"收件人",subject:"主题",body:"邮件正文（可含历史引用）",method:"识别方式",rules:"服务端规则",classify:"识别这封邮件",
    login:"登录后试判自己的邮件",username:"报价助手用户名",password:"报价助手密码",signIn:"登录",create:"去报价助手创建账号",
    result:"识别结果",custom:"自己的邮件",entry:"识别后在这里查看结果。",bodyRef:"本次正文中的原句",subjectRef:"邮件主题中的原文",sourceLabel:"识别方式",
    gptOff:"当前可用服务端规则。服务管理员配置公司的 GPT 接口后可切换识别方式。",gptOn:"选用 GPT 时，邮件抬头和本次正文将发往公司配置的模型接口。",
    busy:"正在识别…",empty:"请填写主题或正文。",error:"处理失败，请稍后重试。",denied:"请用报价助手账号登录。",authError:"请核对报价助手用户名和密码。",modelError:"GPT 接口暂不可用，请检查服务配置或选择规则试判。",signed:"已登录",
    kinds:{inquiry:"新询价",revision:"修改已有报价",other:"无需报价",review:"待判断"},
    why:{ask:"发件人请我们提供价格。",change:"发件人要求调整已有报价或数量。",offer:"发件人把自己的报价发给我们。",order:"发件人在处理已有订单或发货。",ack:"本次回复只是确认收到。",decline:"发件人明确表示无需报价。",attachment:"需求可能在附件中，正文依据不足。",stock:"只问库存或交期，还需确认是否要报价。",subject:"只有抬头线索，尚无法确认本次来意。",unclear:"这段文字尚不足以判断是否要求报价。"},
    cases:{ask:"英语 · 新询价",change:"同主题 · 要求改数量",ack:"同主题 · 仅确认收到",offer:"供应商发来自己的报价",attachment:"正文只写请见附件",spanish:"西班牙语 · 普通主题",stock:"繁体中文 · 只问现货"},
  },
  "zh-TW": {
    home:"報價助手",language:"語言",title:"163 郵件識別試點",intro:"選擇範例，或貼上一封來信。服務會顯示分類及判斷所依據的原句。",
    message:"收到的郵件",examples:"對照範例",from:"寄件者",to:"收件者",subject:"主旨",body:"郵件內文（可含歷史引文）",method:"識別方式",rules:"伺服器規則",classify:"識別這封郵件",
    login:"登入後試判自己的郵件",username:"報價助手使用者名稱",password:"報價助手密碼",signIn:"登入",create:"前往報價助手建立帳號",
    result:"識別結果",custom:"自己的郵件",entry:"識別後在此檢視結果。",bodyRef:"本次回覆中的原句",subjectRef:"郵件主旨中的原文",sourceLabel:"識別方式",
    gptOff:"目前可使用伺服器規則。服務管理員設定公司的 GPT 介面後即可切換。",gptOn:"選用 GPT 時，郵件標頭及本次內文會傳送至公司設定的模型介面。",
    busy:"正在識別…",empty:"請填寫主旨或內文。",error:"處理失敗，請稍後重試。",denied:"請使用報價助手帳號登入。",authError:"請核對報價助手使用者名稱及密碼。",modelError:"GPT 介面暫時無法使用，請檢查設定或選用規則。",signed:"已登入",
    kinds:{inquiry:"新詢價",revision:"修改已有報價",other:"無需報價",review:"待判斷"},
    why:{ask:"寄件者請我們提供價格。",change:"寄件者要求調整已有報價或數量。",offer:"寄件者把自己的報價提供給我們。",order:"寄件者正在處理既有訂單或出貨。",ack:"本次回覆僅確認收到。",decline:"寄件者明確表示無需報價。",attachment:"需求可能在附件中，僅憑內文難以判斷。",stock:"對方只問庫存或交期，仍需確認是否要報價。",subject:"僅有標頭線索，無法確定本次來意。",unclear:"這段文字尚不足以判斷是否需要報價。"},
    cases:{ask:"英文 · 新詢價",change:"同主旨 · 調整數量",ack:"同主旨 · 僅確認收到",offer:"供應商發來自己的報價",attachment:"內文只寫請見附件",spanish:"西班牙文 · 普通主旨",stock:"繁體中文 · 僅詢問現貨"},
  },
  es: {
    home:"Asistente de cotizaciones",language:"Idioma",title:"Prueba de correo 163",intro:"Elige un ejemplo o pega un correo recibido. El servicio identifica la intención y muestra la frase que la respalda.",
    message:"Mensaje recibido",examples:"Ejemplos",from:"De",to:"Para",subject:"Asunto",body:"Cuerpo del mensaje, con el historial si lo hay",method:"Método",rules:"Reglas del servidor",classify:"Clasificar correo",
    login:"Inicia sesión para probar tu correo",username:"Usuario del asistente",password:"Contraseña del asistente",signIn:"Iniciar sesión",create:"Crear una cuenta del asistente",
    result:"Clasificación",custom:"Tu propio mensaje",entry:"Clasifica el mensaje para ver el resultado.",bodyRef:"Frase de la respuesta actual",subjectRef:"Texto del asunto",sourceLabel:"Método",
    gptOff:"Las reglas están disponibles. El administrador puede activar GPT con la API de la empresa.",gptOn:"Si eliges GPT, los encabezados y el texto nuevo se envían a la API configurada por la empresa.",
    busy:"Clasificando…",empty:"Introduce un asunto o un mensaje.",error:"No se pudo procesar la solicitud.",denied:"Inicia sesión con tu cuenta del asistente.",authError:"Comprueba el usuario y la contraseña del asistente.",modelError:"La API de GPT no está disponible. Revisa la configuración o elige las reglas.",signed:"Sesión iniciada",
    kinds:{inquiry:"Nueva solicitud de cotización",revision:"Revisión de cotización",other:"No requiere cotización",review:"Requiere revisión"},
    why:{ask:"El remitente nos solicita un precio.",change:"El remitente pide cambiar la cotización o la cantidad.",offer:"El remitente nos envía su propia cotización.",order:"El mensaje trata de un pedido o envío existente.",ack:"La respuesta solo confirma la recepción.",decline:"El remitente indica que no necesita una cotización.",attachment:"El pedido puede estar en el archivo adjunto.",stock:"Solo pregunta por existencias o plazos.",subject:"El asunto por sí solo no confirma la intención actual.",unclear:"El texto no indica claramente si se solicita un precio."},
    cases:{ask:"Inglés · solicitud nueva",change:"Mismo asunto · cambio de cantidad",ack:"Mismo asunto · acuse de recibo",offer:"Cotización de un proveedor",attachment:"Mensaje con adjunto",spanish:"Español · asunto genérico",stock:"Chino tradicional · existencias"},
  },
};
copy.en.cases.header = "Explicit request in the subject";
copy["zh-CN"].cases.header = "主题中写明商品、数量和索价要求";
copy["zh-TW"].cases.header = "主旨中寫明商品、數量及詢價要求";
copy.es.cases.header = "Solicitud explícita en el asunto";

const el = (id) => document.getElementById(id);
const opts = new URLSearchParams(location.search);
let preferred;
try { preferred = localStorage.getItem("quote-pilot-lang"); } catch {}
const initial = opts.get("lang") || preferred || "en";
let lang = Object.hasOwn(copy, initial) ? initial : "en";
let samples = [], selected = "", verdict = null, user = null, modelReady = false, deepseekReady = false, revision = 0;
const formFields = ["subject","body","from","to"];
const words = () => copy[lang];
const msg = (key) => { el("notice").textContent = key ? words()[key] : ""; };
const pilotAddress = new URLSearchParams(location.hash.slice(1)).get("mailbox") || "";
if (/^[^@\s]+@163\.com$/i.test(pilotAddress)) el("to").value = pilotAddress;

function result() {
  const w = words();
  el("class-name").textContent = verdict ? w.kinds[verdict.kind] : "";
  el("reason").textContent = verdict ? w.why[verdict.why] : w.entry;
  el("basis").hidden = !verdict?.evidence;
  el("source").textContent = verdict?.source === "subject" ? w.subjectRef : w.bodyRef;
  el("excerpt").textContent = verdict?.evidence || "";
  el("english").textContent = verdict?.english && verdict.english !== verdict.evidence ? verdict.english : "";
  el("origin").textContent = verdict ? w.sourceLabel + " · " + (verdict.engine === "deepseek" ? "DeepSeek" : verdict.engine === "gpt" ? "GPT API" : w.rules) : "";
}
function render() {
  document.documentElement.lang = lang;
  document.title = words().title;
  el("language").value = lang;
  document.querySelectorAll("[data-word]").forEach((element) => { element.textContent = words()[element.dataset.word]; });
  el("sample").replaceChildren(new Option(words().custom,""), ...samples.map(s => new Option(words().cases[s.id],s.id)));
  el("sample").value = selected;
  el("engine").querySelector('[value="gpt"]').disabled = !modelReady;
  el("service-state").textContent = deepseekReady ? words().gptOn.replace(/GPT/g,"DeepSeek") : words()[modelReady ? "gptOn" : "gptOff"];
  el("account").hidden = Boolean(user);
  result();
}
async function api(path, data) {
  const settings = data === undefined ? {} : {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)};
  const response = await fetch("/api/" + path, settings);
  if (!response.ok) { const err = new Error(); err.status = response.status; throw err; }
  return response.json();
}
function sample(id) {
  revision++;
  selected = id;
  const match = samples.find(s => s.id === id);
  el("subject").value = match?.subject || "";
  el("body").value = match?.body || "";
  el("from").value = "";
  verdict = match?.result || null;
  msg(); render();
}
el("sample").addEventListener("change",() => sample(el("sample").value));
formFields.forEach(k => el(k).addEventListener("input",() => {
  revision++; selected = ""; el("sample").value = ""; verdict = null; msg(); result();
}));
el("engine").addEventListener("change",() => { revision++; verdict=null; msg(); result(); });
el("language").addEventListener("change",() => {
  lang = el("language").value;
  try { localStorage.setItem("quote-pilot-lang",lang); } catch {}
  msg(); render();
});
el("classify").addEventListener("click",async () => {
  if (!el("subject").value.trim() && !el("body").value.trim()) { msg("empty"); return; }
  if (selected && el("engine").value === "rules") { verdict=samples.find(s=>s.id===selected).result; msg(); result(); return; }
  if (!user) { el("account").open=true; el("username").focus(); msg("denied"); return; }
  const version=++revision;
  el("classify").disabled=true; msg("busy");
  try {
    const fields=Object.fromEntries(formFields.map(k=>[k,el(k).value]));
    const value=await api("mail-pilot/preview",{...fields,engine:el("engine").value});
    if (version===revision) { verdict=value; msg(); result(); }
  } catch (err) {
    if (err.status === 401) { user=null; el("account").open=true; render(); }
    if (version===revision) msg(err.status===401?"denied":err.status===503?"modelError":"error");
  } finally { el("classify").disabled=false; }
});
el("sign-in").addEventListener("submit",async event => {
  event.preventDefault();
  try {
    const response = await api("login",{name:el("username").value,password:el("password").value});
    user=response.user; el("account").open=false; msg("signed"); render();
  } catch (err) { msg(err.status===401?"authError":"error"); }
  finally { el("password").value=""; }
});
render();
Promise.all([api("mail-pilot/examples"),api("session")]).then(([examples,session])=>{
  samples=examples.examples; modelReady=examples.gptReady; deepseekReady=examples.deepseekReady; user=session.user||examples.privateWorkspace;
  if(deepseekReady){el("engine").add(new Option("DeepSeek V4.1 Flash","deepseek"));el("engine").value="deepseek"}
  if (revision === 0) sample("change"); else render();
}).catch(()=>msg("error"));
