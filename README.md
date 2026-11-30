# 设备报价助手

Docker 版提供连接 163 邮箱的销售工作台。Windows 本地演示版提供带样例的原型与房间规划入口。

## 用 Docker 运行销售工作台

在安装了 Docker Engine 和 Compose v2 的 Linux 服务器上解压部署包，进入含有 `compose.yaml` 的目录，执行以下命令。首次配置会提示输入 DeepSeek 密钥和网易邮箱授权码，并生成工作台登录密码。重复运行保留已有凭据。

```bash
sudo python3 deploy/setup_secrets.py
sudo docker compose config --quiet
sudo docker compose up --build -d --wait
sudo docker compose ps
```

默认邮箱为 `aisalesdemo10086@163.com`，工作台使用 HTTPS 的 8443 端口，登录名为 `sales`。密码文件位于 `.private/operator_password`，管理员可在服务器终端查看。可在项目的 `.env` 中设置 `QUOTE_IMAP_ADDRESS`、`QUOTE_PUBLIC_IP`、`QUOTE_HTTPS_PORT` 或 `QUOTE_BIND_ADDRESS`。容器通过 Docker secrets 读取密钥。

首次启动会为指定公网 IP 签发自签名证书。可从已核验身份的服务器用 `docker compose cp sales:/var/lib/quotations/tls.crt ./workspace.crt` 导出公钥证书，供客户端校验。数据库与证书保存在 `lx-quotation_records` 数据卷中，更新镜像及重启会沿用现有数据。状态接口为 `/healthz`，页面、收件内容和业务接口均需登录。

销售工作台首次连接会只读同步最近 7 天最多 20 封邮件，之后每 2 分钟按 IMAP UID 获取新来信。AI 分类在独立线程中处理，收件和分类分别重试。首次同步之前在收件箱显示“—”。“收件箱总数”和“未读”来自网易，“已同步来信”显示已收取的邮件及分类。点击主题可以查看原文和识别依据。工作台只把询价、修改和需要人工核对的来信纳入业务流程。DeepSeek 使用官方接口名 `deepseek-flash` 对应本次指定的版本。 [DeepSeek 模型文档](https://api-docs.deepseek.com/quick_start/pricing/)

订单依次进入选配材质和折扣、库存核验、报价单。商品档案可登记厂家编号，同一厂家缺货的型号合并拟成一封邮件。销售手填厂家收件地址，在“公司发件邮箱”启用 163 发件并确认发送后才会投递。厂家回信按邮件链和发件人归入原询货。缺货汇总按北京时间在次日零点关闭，历史回复可继续查看。初始库存包括 `FLO-305PT` 5 件和 `MET-WT-2430` 20 件。

## 在 Windows 用代码查收真实邮箱

在已安装 Python、项目依赖和 pywin32 的本机运行 `python deploy/windows_mailbox.py` 可执行一次实际收件，命令只输出数量与分类。加上 `--serve` 可在 `127.0.0.1:8136` 持续收件并查看工作台。登录资料位于当前用户专属的 `.private/inbox/local-login.txt`。邮箱及模型凭据使用 Windows DPAPI 保存。

## 启动 Windows 本地演示版

在 Windows 双击同目录的 **启动报价助手.cmd**，用浏览器打开 `http://127.0.0.1:8126`。项目已经附带构建完成的前端。首次使用可在登录面板选择“创建账号”。启动窗口按 Ctrl+C 停止。运行环境为 Python 3.10 或更高版本及 Flask。

163 邮件试判入口为 `/mail-pilot.html`。服务提供四语界面，可直接比较样例。登录报价助手后可提交来信的发件人、收件人、主题和正文，返回分类与原文依据。手动试判在请求内处理，邮件内容不写入数据库。服务默认提供规则预判。在服务进程环境设置 `QUOTE_GPT_API_KEY` 和 `QUOTE_GPT_MODEL` 后，页面可选 GPT。公司使用兼容的 Responses API 网关时，可设置 `QUOTE_GPT_BASE_URL` 为网关的 HTTPS API 根地址。识别页显示实际使用的方式。

如需在另一台电脑安装运行依赖，在本目录执行以下命令。

```powershell
python -m pip install -r backend/requirements.txt
python backend/server.py
```

多位同事通过同一台主机使用时，运行 `python backend/server.py --host 0.0.0.0 --port 8126`，在同一局域网访问该主机的局域网地址及端口。服务默认仅监听本机。每人使用独立账号。

## 从设备到报价

1. “帮我规划房间”支持尺寸、入口、设备摆放、拖动、旋转、复制、删除、吸附、撤销和重做。房间页的 **Start with a ready-made room** 提供 Small cafe（20 × 30 ft，6 件设备）、Diner（30 × 40 ft，10 件）和 Bar and grill（40 × 50 ft，15 件）。预设设备均出自 FLO / MET / LIT 价格册，可在画布或按型号汇总的已摆放清单中选取和替换。商品库按分类展示名称、用途、型号、尺寸、座位适用性和 PDF 单价，可用四种界面语言检索。布局检查提示越界、重叠、间距、入口占用及按 36 英寸通道估算的可达性。
2. “我知道需要什么”有邮件、描述、搜索、文本清单导入和本人上次报价复购五个入口。识别的型号先预览，重复数量合并。多个候选时可以选择，未知型号显示在未匹配清单中。搜索和复购可直接加入购物车。
3. 在配置页可以切换附件内同系列的型号。平面图只采用目录中有宽深的设备。购物车也可报价配件和缺少完整平面尺寸的设备。
4. 在页头打开“我的账户”，选择“库存维护”，同事可共同更新每个具体目录条目的库存和预计到货日。空库存表示待确认，0 表示已确认无现货。两人修改同一条旧记录时，服务会提示刷新。
5. 报价前按型号合并平面图和购物车的数量。预览或保存时后端重新读取目录价、折扣和库存。保存后可查看该时点的报价和库存，打印或另存 PDF。复购加入旧单的设备和数量，再按当前目录与库存报价。

## 商品、折扣和运费

商品种子来自随项目使用的 FLO / MET / LIT 2026 价格册。目录共 **416 条带价格的表格记录，414 个不同的型号**。有两组同号条目，各自保留条目编号、原型号和目录说明。其中 **262 条**属于设备类别且表格中明确标出宽、深，可按比例摆放。其他条目可搜索和报价。商品记录包含 PDF 文件页、印刷页、原始价格类型及美元金额，原附件由用户另行保管。

模拟折扣为 **0%、5%、10%**，新草稿默认 0%。模拟参考运费为 **每份非空报价 US$50**，单列“运费另计”。报价合计只含折后商品金额。后端使用整数美分计算，先将折后单价四舍五入到分，再乘数量。演示值集中在 `backend/business.py` 的 `POLICY`。

例如，MET-WTH-2430 目录单价 US$544，两件原价 US$1,088，选择 5% 模拟折扣后报价合计 US$1,033.60，参考运费 US$50 另列。

## 代码和数据

| 位置 | 用途 |
| --- | --- |
| `frontend/src/app` | 中文工作台、账号入口、步骤导航、草稿同步和打印样式 |
| `frontend/src/components` | 平面图、五个下单入口、逐行配置、库存维护、个人记录与报价单 |
| `frontend/src/lib/model.ts` | 前端类型、目录筛选、布局几何和金额预览 |
| `frontend/out` | 已构建的静态前端，由同一本地服务提供 |
| `backend/server.py` | 会话、个人记录、草稿和库存接口 |
| `backend/business.py` | 目录白名单、询价解析、数量校验、折扣和报价快照 |
| `backend/data/catalog.json` | 由附件提取的商品种子 |
| `backend/data/quotes.sqlite3` | 首次启动时建立，保存本机用户、会话、库存、布局和报价 |

在后端停止后可备份 SQLite 数据库。如需重新导入相同版式的价格册，安装 `pdfplumber` 后运行 `python backend/import_catalog.py "价格册的绝对路径.pdf"`。同号不同配置以独立条目保留。已保存的报价使用当时的快照。

## 本地业务接口

这些路径由独立项目定义。参考页的业务逻辑在浏览器内运行。

| 功能 | 方法和路径 | 主要字段 |
| --- | --- | --- |
| 账号与会话 | POST /api/register、/api/login、/api/logout，GET /api/session | name、password，服务设置 HttpOnly 会话 Cookie |
| 目录及定价规则 | GET /api/catalog，可加 q 查询 | products、policy，价格以美分保存 |
| 邮件、描述及清单解析 | POST /api/parse | text、mode → lines、choices、missed、facts |
| 个人草稿 | GET、PUT /api/draft | draft、version，同时编辑时检测版本冲突 |
| 个人布局 | GET、POST /api/layouts，DELETE /api/layouts/{id} | name、draft，读取时按当前用户筛选 |
| 共享库存 | GET /api/inventory，PUT /api/inventory/{目录条目 ID} | onHand、eta、version，记录更新人 |
| 报价预览 | POST /api/quote-preview | draft → lines、subtotalCents、discountCents、totalCents、mockFreightCents |
| 保存与读取个人报价 | POST、GET /api/quotes，GET /api/quotes/{id} | draft、requestId，同一次保存可重试，返回金额、库存和项目快照 |

## 修改前端

在 `frontend` 目录执行下列命令，然后刷新本地后端页面。

```powershell
npm ci
npm run typecheck
npm run build
```

附件中两个同号记录是 LIT-AEHP36-ISDD 和 FLO-122。用完整型号查询可看到候选行，并可按原文说明核对配置。

运行 `python -m unittest discover -s backend` 可复查同号候选、数量解析、折扣与运费，以及两个账号之间的记录隔离。测试使用临时数据库。
