# 报价助手数据库结构

## 价格册商品目录

FLO / MET / LIT 2026 价格册由 `backend/import_catalog.py` 提取为 `backend/data/catalog.json`。服务首次启动时将商品写入工作区数据库的 `catalog_products` 表，随后从该表读取目录，按条目 ID 和 SKU 建立查询索引。相同种子重启时跳过导入。当前有 416 条商品记录、414 个不同的 SKU。

| 字段 | 含义 |
| --- | --- |
| `id`、`sku` | `id` 唯一区分目录条目。`sku` 是印刷型号，同号配置可有多条。 |
| `name`、`category`、`detail` | 价格册商品名称、类别和规格原文。 |
| `priceCents`、`priceBasis` | 整数美元美分。`LIST` 为目录价，`NET` 为净价。 |
| `widthIn`、`depthIn`、`heightIn` | 英寸，可空。 |
| `pdf_page`、`printed_page` | 供后台核对来源的文件页和印刷页。商品列表接口省略这两个字段。 |
| `placeable` | 是否具备按比例放到平面图的条件。 |

布局用的卡座、餐桌和餐椅定义在 `shared/dining-furniture.json`。家具的位置、类型和旋转保存在 `room.furniture`，用于计算座位数。`items[].product` 指向可报价的目录条目 ID。「已摆放」按条目合并件数，显示数据库中的型号、规格、价格及对应库存。同一 SKU 的不同条目独立计价。

## 持久化业务表

以下结构于 2026 年 11 月 30 日从线上数据库的 SQLite 元数据读取。两个 SQLite 文件存放在 Docker 的 `lx-quotation_records` 数据卷中。字段类型为 SQLite 声明类型。


### `workspace.sqlite3`

| 表 | 用途 | 字段与类型 | 主键 |
| --- | --- | --- | --- |
| `assignments` | 询价与项目的归属 | `scope TEXT`, `inquiry TEXT`, `project TEXT` | `scope`, `inquiry` |
| `catalog_products` | 商品主数据 | `id TEXT`, `sku TEXT`, `name TEXT`, `category TEXT`, `detail TEXT`, `price_cents INTEGER`, `price_basis TEXT`, `width_in REAL`, `depth_in REAL`, `height_in REAL`, `pdf_page INTEGER`, `printed_page INTEGER`, `placeable INTEGER` | `id`，另设 SKU 非唯一索引 |
| `catalog_imports` | 目录导入版本 | `source TEXT`, `sha256 TEXT`, `imported_at INTEGER` | `source` |
| `check_rows` | 核验各商品行及结果快照 | `job TEXT`, `idx INTEGER`, `product TEXT`, `need INTEGER`, `status TEXT`, `result TEXT` | `job`, `idx` |
| `checks` | 一次商品、价格与库存核验 | `id TEXT`, `scope TEXT`, `project TEXT`, `inquiry TEXT`, `signature TEXT`, `created INTEGER` | `id` |
| `customer_outbox` | 给客户发送的邮件任务及 MIME 原件 | `scope TEXT`, `id TEXT`, `inquiry TEXT`, `started INTEGER`, `state TEXT`, `envelope TEXT`, `mime BLOB` | `scope`, `id` |
| `desk_records` | 按版本保存布局、订单、报价等工作台记录 | `scope TEXT`, `version INTEGER`, `payload TEXT` | `scope` |
| `events` | 操作记录和 AI 处理事件 | `scope TEXT`, `inquiry TEXT`, `label TEXT`, `stamp INTEGER`, `actor TEXT`, `old TEXT`, `new TEXT` | SQLite rowid |
| `evidence_edits` | 人工核对后修订的字段 | `scope TEXT`, `inquiry TEXT`, `key TEXT`, `value TEXT` | `scope`, `inquiry`, `key` |
| `field_reviews` | 识别字段原值、确认值和来源位置 | `scope TEXT`, `inquiry TEXT`, `item TEXT`, `field TEXT`, `proposed TEXT`, `confirmed TEXT`, `stamp INTEGER`, `anchor TEXT` | `scope`, `inquiry`, `item`, `field` |
| `imap_mail` | 来信内容、分类状态、关联询价与分类依据 | `scope TEXT`, `account TEXT`, `mid TEXT`, `received INTEGER`, `content TEXT`, `state TEXT`, `inquiry TEXT`, `decision TEXT` | `scope`, `account`, `mid` |
| `imap_state` | IMAP 游标、最近检查时间、收件统计及错误 | `scope TEXT`, `account TEXT`, `epoch TEXT`, `cursor INTEGER`, `last_checked INTEGER`, `error TEXT`, `messages INTEGER`, `unseen INTEGER`, `classification_error TEXT` | `scope`, `account` |
| `intakes` | 询价原始材料、附件表格和房间订单的布局快照 | `scope TEXT`, `id TEXT`, `payload TEXT` | `scope`, `id` |
| `inventory` | 工作区内维护的设备单价、现货与交期 | `scope TEXT`, `product TEXT`, `unit INTEGER`, `qty INTEGER`, `eta TEXT`, `changed INTEGER` | `scope`, `product` |
| `mail_answers` | 从邮件关联的 SKU、数量与原文摘录 | `scope TEXT`, `mid TEXT`, `sku TEXT`, `qty INTEGER`, `excerpt TEXT` | `scope`, `mid`, `sku` |
| `mail_items` | 按询价串联的收发邮件、附件和报价快照 | `scope TEXT`, `mid TEXT`, `inquiry TEXT`, `direction TEXT`, `kind TEXT`, `sender TEXT`, `subject TEXT`, `body TEXT`, `stamp INTEGER`, `reply_to TEXT`, `refs TEXT`, `parent TEXT`, `method TEXT`, `quote_id TEXT`, `snapshot TEXT`, `docs TEXT` | `scope`, `mid` |
| `manufacturers` | 厂家，name_key 用于标准化名称去重 | `scope TEXT`, `id TEXT`, `name TEXT`, `name_key TEXT` | `scope`, `id` |
| `private_mailboxes` | 收件邮箱与工作区的关联 | `address TEXT`, `scope TEXT` | `address` |
| `private_senders` | 旧版工作区的发件启用记录，现由服务端预设发件邮箱 | `scope TEXT`, `address TEXT` | `scope` |
| `product_manufacturers` | 商品目录条目与厂家编号的映射 | `scope TEXT`, `product TEXT`, `manufacturer TEXT` | `scope`, `product` |
| `projects` | 项目编号与名称 | `scope TEXT`, `id TEXT`, `name TEXT`, `created INTEGER` | `scope`, `id` |
| `quote_mail_files` | 随报价邮件留存的 MIME 附件 | `scope TEXT`, `mid TEXT`, `mime BLOB` | `scope`, `mid` |
| `spaces` | 工作区及创建时间 | `scope TEXT`, `started INTEGER` | `scope` |
| `supplier_deliveries` | 按营业日及厂家汇总的问询、状态及回信 | `scope TEXT`, `id TEXT`, `day INTEGER`, `manufacturer TEXT`, `project TEXT`, `inquiry TEXT`, `started INTEGER`, `state TEXT`, `payload TEXT` | `scope`, `id` |

### `accounts.sqlite3`

| 表 | 用途 | 字段与类型 | 主键 |
| --- | --- | --- | --- |
| `drafts` | 用户草稿及版本 | `owner INTEGER`, `version INTEGER`, `data TEXT` | `owner` |
| `inventory` | 账号版库存及编辑版本 | `product TEXT`, `on_hand INTEGER`, `eta TEXT`, `version INTEGER`, `editor INTEGER`, `changed TEXT` | `product` |
| `layouts` | 用户保存的房间布局 | `id TEXT`, `owner INTEGER`, `name TEXT`, `data TEXT`, `created TEXT` | `id` |
| `quotes` | 已存报价、草稿和金额快照 | `id TEXT`, `owner INTEGER`, `nonce TEXT`, `name TEXT`, `draft TEXT`, `data TEXT`, `created TEXT` | `id` |
| `sessions` | 用户会话与到期时间 | `token TEXT`, `owner INTEGER`, `expires INTEGER` | `token` |
| `users` | 账号与密码散列 | `id INTEGER`, `name TEXT`, `login TEXT`, `hash TEXT` | `id` |

## 主要关联

- `scope` 区分工作区。`assignments.inquiry` 关联 `intakes.id`，`assignments.project` 关联 `projects.id`。
- `imap_mail` 以工作区、邮箱和 Message-ID 去重。分类结果的 `decision.processed` 是分类完成时间，`received` 是邮件到达邮箱的时间。
- `inventory.product`、`check_rows.product`、`product_manufacturers.product` 使用目录条目 `id`。`check_rows.job` 关联 `checks.id`。
- `product_manufacturers.manufacturer` 与 `supplier_deliveries.manufacturer` 关联 `manufacturers.id`。厂家收件地址由销售填写。
- `quote_mail_files` 保存报价邮件内容。客户来信的附件解析当前支持 Excel 和 CSV。商品目录可以追溯到原价格册的页码。
