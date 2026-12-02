import type { Text } from "./model";

type TourModule = {
  key: "home" | "projects" | "tasks" | "room" | "needs" | "suppliers" | "quotes" | "dashboard" | "logs";
  definition: Text;
  features: Text;
  sales: Text;
  admin: Text;
};

export const tourModules: TourModule[] = [
  {
    key: "home",
    definition: ["The daily inbox for sales inquiries.", "日常处理询价的待办首页。", "日常處理詢價的待辦首頁。", "La bandeja de trabajo diaria para las consultas de venta."],
    features: ["See inquiries awaiting review, being read by AI, awaiting a project, or already completed. Open a status to see its inquiries.", "汇总待处理、AI 识别中、待归入项目和已完成的询价，点击即可查看明细。", "彙整待處理、AI 辨識中、待歸入專案和已完成的詢價，點選即可查看明細。", "Agrupa las consultas pendientes, en lectura con IA, por asignar a un proyecto y completadas. Selecciona un estado para ver el detalle."],
    sales: ["See which customer email to follow up on first.", "打开就知道今天先跟进哪封邮件。", "打開就知道今天先跟進哪封郵件。", "Decide qué correo atender primero."],
    admin: ["See where inquiries are piling up.", "看出询价积压在哪个环节。", "看出詢價積壓在哪個環節。", "Detecta en qué etapa se acumulan las consultas."],
  },
  {
    key: "projects",
    definition: ["One file for each customer project.", "按客户项目整理业务资料的档案库。", "按客戶專案整理業務資料的檔案庫。", "Un expediente para cada proyecto de cliente."],
    features: ["Create or find a project and keep customer emails, supplier replies, room layouts and quotations together.", "创建和查找项目，归集客户邮件、供应商回复、房间布局及报价单。", "建立和查找專案，彙整客戶郵件、供應商回覆、空間配置及報價單。", "Crea y busca proyectos. Reúne los correos del cliente, las respuestas de proveedores, los planos y las cotizaciones."],
    sales: ["Pick up the last conversation with the relevant documents at hand.", "在一处找齐资料，接着上次沟通继续跟进。", "在一處找齊資料，接著上次溝通繼續跟進。", "Retoma la última conversación con todos los documentos a mano."],
    admin: ["Trace project progress and the basis for each quote.", "回溯项目进展，核实报价依据。", "回溯專案進度，核實報價依據。", "Revisa el avance del proyecto y en qué se basó cada cotización."],
  },
  {
    key: "tasks",
    definition: ["Turn incoming inquiries into itemized requests.", "将收到的询价邮件转成商品明细的入口。", "將收到的詢價郵件轉成商品明細的入口。", "Convierte las consultas recibidas en listas de artículos."],
    features: ["Read email text and Excel attachments, match models and extract quantities. Select a result to locate and correct it against the original.", "解析邮件正文和 Excel，匹配商品型号、提取数量，支持点击结果定位原文并修正。", "解析郵件內文與 Excel，配對商品型號、擷取數量，點選結果即可定位原文並修正。", "Lee el correo y los archivos Excel, identifica modelos y extrae cantidades. Selecciona un resultado para contrastarlo con el original y corregirlo."],
    sales: ["Skip line-by-line entry and check conflicting quantities at their source.", "省去逐行抄录，遇到数量冲突可直接核对出处。", "省去逐行抄錄，遇到數量衝突可直接核對出處。", "Evita transcribir cada línea y comprueba las discrepancias en su origen."],
    admin: ["Spot-check the source to identify models or fields that are often misread.", "对照原文抽查识别结果，找出容易误识别的商品或字段。", "對照原文抽查辨識結果，找出容易誤判的商品或欄位。", "Contrasta una muestra con los originales para detectar modelos o campos propensos a errores."],
  },
  {
    key: "room",
    definition: ["A visual tool for turning a floor plan into an equipment quote.", "将房间布局转成设备报价的可视化工具。", "將空間配置轉成設備報價的視覺化工具。", "Una herramienta visual que convierte un plano en una cotización de equipos."],
    features: ["Set room dimensions and entrances, place equipment to scale, then review model counts, choose finishes and calculate prices.", "设置房间尺寸和入口，按比例摆放设备，汇总型号与数量，再选配材质、计算价格。", "設定房間尺寸和入口，按比例擺放設備，彙整型號與數量，再選配材質、計算價格。", "Define las medidas y la entrada, coloca los equipos a escala, revisa modelos y cantidades, elige acabados y calcula el precio."],
    sales: ["See the cost as you adjust the layout and generate its equipment list.", "边调整布局边看费用，直接生成设备清单。", "邊調整配置邊看費用，直接產生設備清單。", "Consulta el coste al ajustar el plano y genera la lista de equipos."],
    admin: ["Compare the quote with the plan to catch omissions or double charges.", "对照图纸核查报价，发现漏报或重复计价。", "對照圖紙核查報價，發現漏報或重複計價。", "Contrasta el plano con la cotización para detectar omisiones o cobros duplicados."],
  },
  {
    key: "needs",
    definition: ["Start a purchase request manually.", "由销售主动发起询价的手动入口。", "由業務主動發起詢價的手動入口。", "El punto de partida para registrar una solicitud manualmente."],
    features: ["Paste a customer email or item list, import Excel, or reuse a previous quotation for a new request.", "粘贴邮件或商品清单、导入 Excel，也可复用历史报价生成新需求。", "貼上郵件或商品清單、匯入 Excel，也可重用歷史報價建立新需求。", "Pega un correo o una lista, importa Excel o reutiliza una cotización anterior para iniciar una solicitud."],
    sales: ["Start quoting even when the customer sends only a short message.", "客户即使只发来一段文字，也能快速开始报价。", "客戶即使只傳來一段文字，也能快速開始報價。", "Empieza a cotizar aunque el cliente solo envíe un mensaje breve."],
    admin: ["Review requests from different sources using consistent model and quantity fields.", "用统一的型号和数量明细核查不同来源的需求。", "用統一的型號和數量明細核查不同來源的需求。", "Revisa solicitudes de distintos orígenes con los mismos campos de modelo y cantidad."],
  },
  {
    key: "suppliers",
    definition: ["Follow up with suppliers on items in short supply.", "针对缺货商品向供应商询货的跟进页面。", "針對缺貨商品向供應商詢貨的跟進頁面。", "Un espacio para consultar a los proveedores sobre artículos faltantes."],
    features: ["Compare demand with recorded stock, calculate the shortfall and send separate inquiries to each supplier. Track available quantities and lead times.", "比对需求量与登记库存，计算本次缺货量，按供应商分别询货并跟踪可供数量和交期。", "比對需求量與登記庫存，計算本次缺貨量，按供應商分別詢貨並追蹤可供數量和交期。", "Compara la demanda con las existencias registradas, calcula lo que falta y consulta a cada proveedor por separado. Sigue las cantidades disponibles y los plazos."],
    sales: ["Know how many units are missing, whom to ask and when they can arrive.", "清楚每款缺多少、该问谁、何时能到货。", "清楚每款缺多少、該問誰、何時能到貨。", "Averigua cuánto falta, a quién preguntar y cuándo puede llegar."],
    admin: ["Identify unanswered supplier inquiries and items without a confirmed date.", "找出尚未回复的供应商和交期未定的商品。", "找出尚未回覆的供應商和交期未定的商品。", "Detecta proveedores sin respuesta y artículos sin fecha confirmada."],
  },
  {
    key: "quotes",
    definition: ["Prepare, send and retrieve customer quotations.", "制作、发送和查阅客户报价单的模块。", "製作、寄送和查閱客戶報價單的模組。", "Prepara, envía y consulta cotizaciones para clientes."],
    features: ["Review unit prices, quantities and discounts. Preview or revise the quote and email it as a PDF attachment.", "汇总单价、数量和折扣，支持预览、修订报价，并将 PDF 报价单随邮件发送。", "彙整單價、數量和折扣，可預覽、修訂報價，並將 PDF 報價單隨郵件寄送。", "Revisa precios unitarios, cantidades y descuentos. Previsualiza o modifica la cotización y envíala por correo con el PDF adjunto."],
    sales: ["Send a formal quote and retrieve the original when the customer follows up.", "快速发出正式报价，客户追问时能找回原单。", "快速寄出正式報價，客戶追問時能找回原單。", "Envía una cotización formal y recupera el original si el cliente vuelve a consultar."],
    admin: ["Verify the version, amount and discount sent to the customer.", "核实发给客户的报价版本、金额和折扣。", "核實寄給客戶的報價版本、金額和折扣。", "Comprueba la versión, el importe y el descuento enviados al cliente."],
  },
  {
    key: "dashboard",
    definition: ["A view of project progress, AI accuracy and processing times.", "统计业务进展、AI 识别质量和处理效率的页面。", "統計業務進度、AI 辨識品質和處理效率的頁面。", "Una vista del avance, la calidad de la IA y los tiempos de gestión."],
    features: ["See project counts, work completed by AI, model and quantity accuracy measured against human review, and time spent at each step.", "展示项目数、AI 完成量、经人工核对的型号与数量识别准确率，以及各环节耗时。", "顯示專案數、AI 完成量、經人工核對的型號與數量辨識準確率，以及各環節耗時。", "Consulta proyectos, tareas completadas por la IA, precisión de modelos y cantidades contrastada con revisión humana y tiempos por etapa."],
    sales: ["Find inquiries awaiting review and shortages that need follow-up.", "从汇总数据找到待核对的询价和需跟进的缺货项。", "從彙整資料找到待核對的詢價和需跟進的缺貨項。", "Localiza las consultas por revisar y los faltantes que requieren seguimiento."],
    admin: ["See which steps take longest and which fields produce the most errors.", "判断处理慢在哪一步、哪些字段最常出错。", "判斷處理慢在哪一步、哪些欄位最常出錯。", "Identifica qué etapa tarda más y qué campos presentan más errores."],
  },
  {
    key: "logs",
    definition: ["A chronological record of staff and system activity.", "按时间记录人工和系统操作的日志。", "按時間記錄人員與系統操作的日誌。", "Un historial cronológico de las acciones del personal y del sistema."],
    features: ["Find events by date, project or email. See who acted, what changed, the previous value and the result.", "按日期、项目或邮件检索，查看操作人、操作内容、变更前信息和处理结果。", "按日期、專案或郵件檢索，查看操作人、操作內容、變更前資訊和處理結果。", "Busca por fecha, proyecto o correo. Consulta quién actuó, qué hizo, el valor anterior y el resultado."],
    sales: ["Check the last completed step before following up on an inquiry.", "确认一封询价上次处理到了哪一步，避免重复跟进。", "確認一封詢價上次處理到哪一步，避免重複跟進。", "Comprueba cuál fue el último paso para evitar repetir gestiones."],
    admin: ["Trace an issue to its time, step and operator.", "定位异常发生的时间、环节和相关操作人。", "定位異常發生的時間、環節和相關操作人。", "Localiza la hora, la etapa y la persona implicada en una incidencia."],
  },
];
