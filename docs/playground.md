# 实验台与 Agent 使用指南

[项目首页](../README.md) · [协议入口](protocol/README.md) · [框架接入](framework.md) · [独立运行 Agent](#单独运行-agent) · [业务接口](#业务接口)

以下命令均在仓库根目录运行。首次使用请先阅读[本地启动](../README.md#本地启动)。

## 运行示例

两个示例分别启动，各标签页保存自己的演示进度。首次运行请在仓库根目录执行 `npm ci`。手动操作和脚本回放无需模型密钥。

| 示例 | 本地开发 | 构建与预览 |
| --- | --- | --- |
| 订单实验台（默认） | `npm run dev`，业务 5173、Agent 5180 | `npm run build`、`npm run preview` |
| 文件上传与下载 | `npm run dev:files`，业务 5193、Agent 5200 | `npm run build -- --mode files` |
| 待办清单（可选模型） | `npm run dev:tasks`，业务 5174、Agent 5181 | `npm run build:tasks`、`npm run preview:tasks` |

## 待办 Agent

运行 `npm run dev:tasks`，打开[待办工作台](http://127.0.0.1:5174/tasks)或[单独的 Agent 控制台](http://127.0.0.1:5174/tasks?view=agent)。在同一标签页切换控制台和工作台会保留当前进度。点击“返回工作台”可同时查看任务清单、AI 视图与执行日志。

- 离线使用时，可选择“脚本回放”跨页查看任务，或在控制台输入 `open("/plan")`、`read()` 等本地指令。
- 配置模型后可选择顶部示例，或直接输入“列出未完成的任务和计划日期”。点击“停止任务”可中止执行，已完成的变更会保留。“调用明细”显示每轮 Markdown、工具调用、执行结果和 Token 用量。
- 两个应用共用[模型配置和调用说明](#pi-agent-与-deepseek)，各自维护独立会话。自然语言任务会将任务、页面和简短历史发送给 DeepSeek，可能产生费用，请使用模拟数据。

## 语义字段与服务端渲染

启动 `npm run dev:tasks` 并打开[任务安排](http://127.0.0.1:5174/plan)。每项任务的日期可从人类视图或 AI 视图编辑，变更同步到待办和已完成列表。参考[语义字段接入指南](framework.md#语义字段与渲染解耦)、[React 日期控件](../examples/tasks/date-picker.tsx)和[页面声明](../examples/tasks/app.ts)。

页面通过 `Field` 声明日期范围、必填规则和业务回调，通过 `Action` 声明完成任务。服务端生成日期输入框和清空按钮，AI 端可提交 `{"fields":{"plannedDate.2":"2028-02-29"}}` 设置日期，或使用空字符串清空。HTTP 请求还需要当前版本和 `view`。

## 控件状态

在[待办事项](http://127.0.0.1:5174/tasks)试填任务内容。空白时人类端的“添加”按钮变灰，AI 看到 `[添加](submit:2)（暂不可用 · 请填写任务内容）`。填写内容后点击添加，服务端校验并保存。订单示例也会说明缺少哪些资料、优惠券还差多少钱、哪些商品已售罄。参见[控件状态接入说明](framework.md#控件状态)。

## 观察一次提交

切换到「原始 MD」查看页面声明和引用，再切回「AI 视图」执行操作。编辑时的草稿只在当前输入框里，点击保存才会发出请求。若要比较传输数据、解释后的页面和模型输入，请看[三者的区别](protocol/README.md#三种数据)。

## 顶层功能菜单

新会话、重置环境和访问[首页](http://127.0.0.1:5173/)默认打开功能菜单。模型先看到五个编号、对应的页面路径和功能说明。它可以根据任务自行选页。试试「张三是哪座城市的客户，会员等级是什么？再列出他的所有订单，核对总金额。」

![顶层功能菜单及 Markdown](menu.png)

- 菜单由 [menu.page.ts](../examples/commerce/pages/menu.page.ts) 基于[路由表](../packages/mdui/src/core/routes.ts)生成。首页不含订单记录、客户资料或表单字段。
- 业务页提供「功能菜单」入口，也可以执行 `open("/")`。进入子页面后 `back()` 逐层返回。正在编辑或选择商品时，先处理当前表单或弹窗。
- 外部 Agent 可随时读取[菜单 Markdown](http://127.0.0.1:5173/mdui/menu)。当前页为菜单时返回可点击的编号。在其他页面上，它列出路径和当前可用的跳转命令，不改变页面状态，也不复用首页的编号。
- 直接打开业务页或在当前页继续任务时沿用当前 Markdown，不重复发送整个目录。可运行 `npm run verify:ai -- 菜单选页查单` 从首页复测。

## 五个业务页面

| 页面 | 可操作内容 |
| --- | --- |
| [订单查询](http://127.0.0.1:5173/orders) | 按单号、客户、商品和状态筛选，查看、编辑、模拟付款、取消和发货 |
| [新增订单](http://127.0.0.1:5173/orders/new) | 独立草稿页，客户、商品、配送、优惠券和核对均使用弹窗 |
| [客户管理](http://127.0.0.1:5173/customers) | 新增或编辑姓名、等级和城市，按客户 ID 查单或直接开单 |
| [经营统计](http://127.0.0.1:5173/stats) | 按客户或状态分组，点「查订单」保留筛选并进入明细 |
| [用户管理](http://127.0.0.1:5173/users) | 账号启停、角色维护和关联订单 |

客户与账号共享 ID 和姓名。新增客户同步创建访客账号。有效订单包含待付款，排除已取消。已收款包括待发货、已发货与已完成。应付金额按订单优惠后金额加运费计算，已取消订单保留笔数，金额按零计。所有分组金额覆盖筛选结果的全部页。

## 试用跨页任务

打开 [用户管理](http://127.0.0.1:5173/users) 或 [订单查询](http://127.0.0.1:5173/orders)。点击顶栏切换页面，点击用户行的「订单」按用户 ID 精确查单，点击订单中的姓名查看该用户。标题左侧的返回箭头会恢复上一页的筛选和页码，已经修改的数据会保留。

- 从用户页发起「查张三的角色和所有订单，列出单号、状态和金额」。初始数据里张三是管理员，关联 #1001、#1007 和 #1013。
- 从订单页发起「查订单 #1003 的用户，去用户管理核对账号状态」。初始结果是王五，账号已禁用。
- 发起「给张三的待发货订单发货，并确认新状态」。初始数据中仅 #1001 符合条件，操作后变为已发货。所有订单、付款和物流状态都是当前客户端的演示数据。

[路由](../packages/mdui/src/core/router.ts) 将页面跳转注册成有编号的动作。模型可以点击 Markdown 里的导航、订单或用户名，无需预先知道页面路径。每次调用提供当前页面的完整或精简 Markdown，以及最多三条最近的操作摘要。摘要保留相关来源行，便于跨页核对。历史编号不可复用。

![跨页查询示例](orders.png)

## 订单弹窗

在订单查询中点击「新增订单」，选择客户和商品，再核对订单并确认创建。也可以从用户行进入该用户的订单，系统会预填对应客户。试试指令「给张三创建订单，2 个无线鼠标、1 个机械键盘，选满600减80，门店自提，不付款」。

![商品选择弹窗与当前 Markdown](products.png)

- 客户、商品、配送和优惠券均通过子弹窗选择。「确认选择」将临时变更写回草稿，取消、关闭、在弹窗内按 Esc 或执行 `back()` 只退一层。模型只能操作顶层 Markdown 中的字段和链接。
- 商品支持搜索、翻页和多选。在 `:::form search` 中用搜索编号提交 `query`。收到结果后，按新页面 `:::form selection` 中的编号确认数量。按业务字段名（如 `quantity.2`）填写商品行数量，与确认选择的 submit 编号一次提交，数量为 0 表示未选。库存不足时不能超选。最终确认创建才占用库存，取消订单会释放库存。
- 价格按分计算，商品满 300 减 30、满 600 减 80，任选一张，不叠加。降低数量后若未达门槛，优惠券自动移除。门店自提免费，标准快递 12 元，商品原价满 299 元免标准运费，加急配送 20 元。快递信息仅限虚构数据。
- 待付款订单可在详情内编辑或模拟付款。付款后进入待发货状态，后续可模拟发货与完成。没有实际支付或物流操作。
- 数据与计价见 [order-data.ts](../examples/commerce/pages/order-data.ts)，弹窗流程见 [orders.page.ts](../examples/commerce/pages/orders.page.ts)。

## iframe 与单页面模式

跨域接入请使用[独立的 Bridge 示例](../examples/bridge/README.md)。下面的订单实验台使用同源 iframe。

从[默认的 iframe 模式](http://127.0.0.1:5173/?view=iframe)或[单页面模式](http://127.0.0.1:5173/?view=single)打开功能菜单。人类视图顶部的「页面布局」可随时切换。五个业务入口统一使用选定的布局，功能菜单、Markdown 和 Pi 控制台都在外层。

两种模式读取同一份 TypeScript 会话状态，切换布局保留当前页面、筛选、草稿和弹窗。两种布局的人类视图都通过 `/mdui/view-events` 按需读取 HTML，通过 `/mdui/ui-action` 提交带版本的操作。父页和子页无需相互发消息。Pi 通过 HTTP 读取 Markdown 并逐页操作，两种模式使用同一套七场景复测。

单页面模式支持鼠标悬停时联动标记人类视图和 Markdown 控件。iframe 内可直接操作控件，控件编号和执行结果会同步到外层。

## 修改页面逻辑

打开[订单查询](http://127.0.0.1:5173/orders?view=single)，点击「HTML 源码」或「MDL 源码」。在弹窗中切换 [HTML 页面](../examples/commerce/pages/orders.html.tsx)、[MDL 页面](../examples/commerce/pages/orders.mdl.mdx) 和[共享后端](../examples/commerce/pages/orders.page.ts)。两份模板各自编写筛选、订单行和分页，共用后端的数据和事件。查看服务端实际返回的文档时，切换到「原始 MD」。

商城和任务中心的所有页面都支持这三个源码页签。订单详情和编辑复用新增订单模板，任务相关页面共用 [app.ts](../examples/tasks/app.ts)。修改行为可编辑对应的 TypeScript 文件，例如 [users.page.ts](../examples/commerce/pages/users.page.ts)。开发模式下 Vite 重新加载服务后，临时密钥签发的旧上下文会失效。

- `definePage` 绑定页面路径、标题、初始状态以及打开、返回和渲染函数。
- `render` 根据当前状态创建 `Input`、`Select`、`Button`、`Table` 和 `Dialog`。例如将 `pageSize` 改成 4，两种视图都会显示每页 4 条，下一页按钮的编号也会自动调整。
- 事件返回 `{ state, message }`，也可以返回 Promise。请创建新的状态对象，避免直接改写旧状态。运行时在事件开始前和提交时检查页面版本，并在更新后重新生成可用动作。外部 API 写操作仍需要自己的并发控制。
- 按显示顺序创建可见控件。暂不可用的控件保留编号，隐藏的操作不会注册编号。脚本回放针对用户管理示例，调整表格按钮和筛选项时请同步检查回放步骤。

页面逻辑在本地 TypeScript 服务端执行，React 在服务端生成表单，浏览器提交操作。源码查看器提供对应的页面文件，不包含模型配置。开发者不应在页面文件里写入密钥。

## Pi Agent 与 DeepSeek

[Pi Agent Core](https://github.com/earendil-works/pi/tree/main/packages/agent) 负责多轮模型调用、工具校验与调度、事件和中止。独立的 [Agent 服务](../examples/agent-server.ts)为每个任务创建一个 [Pi Agent](../examples/shared/adapters/pi-agent.ts)，通过 [Pi AI 的 DeepSeek 适配器](../examples/shared/adapters/deepseek.ts) 请求模型。实验台发起任务时会传入当前标签页的版本与 view。独立命令行每次运行从初始页开始。模型只读取 Markdown 形式的页面内容，无法访问 HTML、文件或命令行。

Agent 进程从 `~/code/pptgen/config` 下的 `config.toml` 和 `config.local.toml` 的 `[llm]` 读取密钥，后者覆盖前者。可用环境变量 `PPTGEN_CONFIG_DIR` 指定目录，或用 `DEEPSEEK_API_KEY` 单独配置密钥。配置变更后重启 Agent 服务。当前适配器使用 `deepseek-flash`，向 DeepSeek 官方接口请求，关闭深度思考。

点击执行或在控制台输入自然语言时，会将任务、简短历史及 Markdown 发送给 DeepSeek。每轮最多选择当前 Markdown 的一个动作，后端校验版本并返回新页面。首次查看和核对时提供完整 Markdown。同页变更优先发送变化行并保留标题和表头，变化太多、发生错误或模型主动重读时恢复全量。确认写入后提供回执和可见的目标行。单个任务最多调用 24 次。控制台「调用明细」可展开查看每轮的 Markdown、模型文字与工具参数、实际执行指令、回执和用量。模型可对模拟数据自行执行确认。请勿输入敏感信息。每次调用可能计费，控制台总量为已收到响应中的 Token 用量之和，和页面下方本地分词统计的范围不同。停止任务或手动操作可结束自动执行，已经生效的变更保留。

### 只通过 Markdown 操作

Agent 服务和命令行客户端都通过 [MarkdownBrowser](../packages/markdown-browser/src/index.ts) 访问业务服务。它只使用 `GET /mdui/page` 和 `POST /mdui/action`。解释器管理页面版本和引用，Agent 保留本次任务读取过的精简 Markdown 和简短历史。它无法读取未保存的浏览器输入。运行后展开控制台的「调用明细 → 业务接口请求」，可以查看请求参数、请求体字节数、view 大小、响应状态和版本。view 原文不会写入调用日志。

- `submit` 每轮选择一个当前页面的链接。`[编辑](click:83)` 对应 `submit({action:83})`。看到新页面的 `[保存](submit:59)` 后才可用 `submit({action:59, fields:{name:"张三丰"}})` 一次保存。最后一步可带 `done:true`。
- `draft` 在有可填写字段的普通页面提供分步编辑。模型可以调用 `draft({op:"fill", name:"name", value:"张三丰"})`、`draft({op:"select", name:"role", value:"编辑员"})`，然后调用 `submit({action:3})`。重名字段通过 `form` 选择容器。用 `clear` 清空字段，`reset` 撤销草稿。每步消耗一次模型调用，只有提交会发送表单。草稿仅存在于当次任务的解释器中，可在调用明细中查看。一次性提交仍是默认方式。
- `read_page` 在增量信息不足时重新读取全页。版本冲突会停止当前任务，避免重放已执行的动作。
- `review` 在 Markdown 的位置行声明核对步骤时取代普通提交。例如 `核对（确认=1，返回=2）` 对应本页两个 click 链接。停留不产生请求，确认或返回会提交对应链接。打开核对页时 `done:true` 不会结束任务。模型可按用户指示确认模拟数据。
- `report` 在本地结束任务并给出回答、追问或已执行操作的回执。

### 为每个任务传入业务凭证

在可信的 Node.js 宿主中调用 [Pi 适配器](../examples/shared/adapters/pi-agent.ts) 时，可按任务传入 [MarkdownBrowser 的认证配置](../packages/markdown-browser/README.md#自定义请求头和-fetch)。

```ts
const agent = createAgent(businessOrigin)
await agent.run('查询客户张三', {
  headers: { Authorization: `Bearer ${token}` },
})
```

也可以传入 `fetch: authenticatedFetch`，复用已有的登录会话。每个任务创建独立的解释器，配置只用于访问业务服务。多用户并发时为每个用户分别创建 Agent。示例 HTTP 服务的 `/ai/task` 不接收任意请求头或函数，接入时由可信的服务端根据已验证的用户会话提供配置。请勿把凭证放入任务文本。

### 单独运行 Agent

`npm run dev` 和 `npm run preview` 会启动两个独立的 Node 进程。浏览器向业务服务提交手动操作，向 Agent 服务提交自然语言任务，并在本地合并业务回执和 Agent 事件。业务服务不加载模型，也不接收任务文本。Agent 停机时仍可操作业务页面和回放脚本。

要分别管理进程，可在两个终端运行以下命令。先在业务端完成首次构建，再启动 Agent。使用这种方式时无需再运行 `npm run dev`。

```sh
# 终端一
npm run dev:business
# 终端二
npm run dev:agent -- http://127.0.0.1:5173 5180
```

待办示例分别使用 `npm run dev:business -- --mode tasks --port 5174` 和 `npm run dev:agent -- http://127.0.0.1:5174 5181 tasks`。默认 Agent 端口为业务端口加 7，预览时为 4180 或 4181。分开启动时如需其他地址，启动 Vite 或构建网页前设置 `VITE_AGENT_URL`。Agent 仅监听本机，启动参数固定目标业务地址，浏览器跨域请求仅允许该来源及等效的本机地址。

`npm run build:agent` 同时生成常驻 HTTP 服务和一次性命令行客户端。下列两个入口可独立使用，命令行客户端只给 URL 时会打印去掉引用定义和 view 的 Markdown，不调用模型。

```sh
npm run build:agent
node dist-agent/server.mjs http://127.0.0.1:5173 5180
# 另一个终端可直接读取业务页面
node dist-agent/agent.mjs http://127.0.0.1:5173
```

可以仅复制 `dist-agent/` 到另一台机器，进入该目录运行 `npm install --omit=dev`。目录中包含服务、客户端及运行依赖清单。模型密钥在运行 Agent 的机器上配置，部署时请保留 assets 目录。请使用受信任的服务地址。示例服务默认仅允许本机访问，跨机器使用时可通过本地端口转发连接。配置 `DEEPSEEK_API_KEY` 后可以传入任务，可能产生费用。

```sh
node agent.mjs http://127.0.0.1:5173 "查看张三的角色"
```

[独立进程测试](../tests/agent-http.test.ts) 使用模拟模型和一个只有 Markdown 的测试站点验证改名流程，可在 `npm test` 中运行。


## 只用 Markdown 操作

先启动开发服务，再在另一个终端运行下列命令。可通过环境变量 `PORT` 指定端口。

```sh
node examples/agent.mjs 101 查询
node examples/agent.mjs 101 禁用
node examples/agent.mjs 101 启用
```

[示例客户端](../examples/agent.mjs) 是规则脚本，不需要 API Key。它从每次返回的 Markdown 里提取编号，核对确认页中的 ID 和动作，再验证操作结果。网页里的电商回放也读取 Markdown。两者均未调用大模型。

## Agent 接口

任务接口位于 Agent 服务（订单开发环境为 `http://127.0.0.1:5180`）。每个进程同时执行一个任务，重启会清空任务记录。业务上下文由发起任务的客户端保留。

| 方法和路径 | 用途 |
| --- | --- |
| POST /ai/task | 提交 `{"version":1,"view":"...","clientId":"...","task":"打开用户管理"}`，新任务也可从初始页开始。202 表示已受理，执行前重新读取 Markdown 核对版本，过期会中止 |
| POST /ai/stop | 提交空 JSON 对象停止任务，已完成的操作保留 |
| POST /ai/clear | 停止任务并清除 Agent 记录和用量 |
| GET /ai/status | 查看模型就绪状态、任务和调用记录 |
| GET /ai/events | SSE 推送任务状态及日志，用 `?client=客户端标识` 接收本客户端的 page 事件 |

## 业务接口

以下接口位于业务服务（订单开发环境为 `http://127.0.0.1:5173`）。

| 方法和路径 | 用途 |
| --- | --- |
| GET /mdui/menu 或 /mdui/ | 只读功能目录，响应含当前版本，不会切换页面 |
| GET /mdui/page | 默认返回初始页，可用 `X-AI-View` 恢复上下文。响应头 `X-Page-Version` 含页面版本 |
| GET /mdui/users、/mdui/orders、/mdui/orders/new、/mdui/customers、/mdui/stats | 指定页面与当前页面不一致时返回 409，请用导航动作切换页面 |
| POST /mdui/action | 提交 `version`、`view` 和解析出的 `action`、`params`，表单另带 `fields`。也可提交 `command` 或业务名称批次 `actions` |
| POST /mdui/events | 传入当前 view 读取实验台快照，含 Markdown、导航、业务日志和指标，省略业务 HTML 及内部 Page 对象 |

实验台的 AI 视图和控制台指令也通过 `POST /mdui/action` 操作，返回 `text/markdown`。先读取页面并记下版本号。所有带编号的指令都以这次读取为准。

```sh
curl -i http://127.0.0.1:5173/mdui/page
```

从菜单的 `[3]: action:navigate?path=%2Fcustomers "click"` 可解析出跳转目标。将下方的省略号替换成位置行中完整的 view。

```sh
curl -i http://127.0.0.1:5173/mdui/action \
  -H 'Content-Type: application/json' \
  -H 'Accept: text/markdown' \
  -d '{"version":1,"view":"...","action":"navigate","params":{"path":"/customers"}}'
```

`/mdui/action` 返回 Markdown 操作结果和新页面，响应头提供新版本。旧的 `/mdui/users/schema` 接口已移除。实验台内部的状态同步及模型动作回传仍使用结构化数据，模型无法从页面输入中读取 HTML、内部页面对象或 TypeScript 源码。遇到 HTTP 409，请重新读取页面并核对目标，切勿照搬过期的编号。无效指令或非法字段值返回 HTTP 400。

| 指令 | 作用 |
| --- | --- |
| `open("/")` | 返回根菜单，保留已保存的业务数据 |
| `open("/users")` | 打开用户列表，正在编辑时请先退出表单 |
| `open("/orders")` | 打开全部订单，清除订单筛选 |
| `read()` | 读取当前页面，版本保持不变 |
| `submit({"fields":{"query":"张三"}})` | 控制台在无容器的用户列表页提交筛选条件 |
| `click(5)` | 控制台在本地解析当前页的操作引用 |
| `back()` | 关闭弹窗、返回上一页，或在无历史记录时清除筛选 |

### 批量操作与增量 Markdown

从未筛选的客户管理页开始，将版本和 view 换成当前值。两个筛选条件可随同一次请求提交。

```sh
curl -i http://127.0.0.1:5173/mdui/action \
  -H 'Content-Type: application/json' \
  -d '{"version":6,"view":"...","fields":{"query":"张三","level":"金卡"},"delta":true}'
```

- 兼容旧版脚本的 `actions` 批次中，点击写业务名称，填写写成 `[字段, 值]`。重名操作用 `"张三/订单"` 或 `"#101/订单"`，返回用 `"back"`。跨页和弹窗切换后只能用名称。仅匹配当前可见控件。`/mdui/action` 的批次不能填写或提交显式表单，请按 [MDL 表单规则](protocol/mdl.md#31-表单容器) 一次提交该表单的字段与动作。
- 批量操作按完整用户目录判断同名，筛选和翻页不会消除歧义。同名时请先核对身份，再用 `"#101/开单"`、`"#101/选择"` 等指定当前可见的行。在订单列表点击同名用户时用订单号，如 `"#1001/张三"`。仅传姓名、按钮名或控件编号会返回 400。HTTP 操作入口拒绝直接提交数字编号。
- 每批最多 20 步。遇到核对页、保存、确认提交或错误会停下。已完成的操作保留，不会回滚。用 `X-Actions-Completed` 核对已完成步数，避免重放整批。Pi Agent 不使用此批量接口。
- 响应先给执行结果，空行后给 Markdown。默认全量。开启 `delta` 后检查 `X-Page-Mode`。若为 `delta`，仅在本地版本等于 `X-Base-Version` 时合并。按 `@行号 内容` 逐行覆盖，行号从 1 开始，空内容表示空行。将总行数调到增量标题标明的行数，再更新至 `X-Page-Version`。版本不符时先从宿主获取有效的 version 和 view，再用 `read()` 重读。无上下文的 GET 将打开初始页。若为 `full`，直接替换页面。
- 浏览器展示已解析的 Markdown 正文，只有可用编号可以点击。Pi 使用独立可读的增量，保留当前筛选、表头、分页和控件状态。未变行只显示身份和操作，模型可用 `read_page` 补读数据。同一页面没有更短的增量时，返回全量。
- TypeScript 页面可声明 `batchHint`，由 Markdown 渲染器统一展示。批次中的控件名在执行到该步时解析，跨页后使用新页面的控件名。提示里的示例值由模型用任务参数替换。

## 统计与验证

运行 `npm run verify:ai` 使用真实 DeepSeek 和七份独立的初始模拟数据，不修改浏览器会话。会按账号用量计费。也可运行 `npm run verify:ai -- 多商品下单` 只测一项。脚本核对页面状态和关键结果，不保证自然语言的每句话都正确。

<details>
<summary>历史版本的批次测试记录</summary>

以下是历史版本跨页批次的实测记录。当前 Agent 逐页读取 Markdown，调用次数和消耗会不同。

| 任务 | 调用次数（优化前 → 后） | API 总 tokens（优化前 → 后） | 核对结果 |
| --- | ---: | ---: | --- |
| 表单操作 | 1 → 1 | 723 → 740 | 点击取消后回到客户列表，客户数量保持 24 |
| 菜单选页查单 | 3 → 3 | 2,955 → 3,104 | 自主进入客户管理，再查张三的 3 笔订单，合计 787 元 |
| 按客户统计后查单 | 5 → 3 | 5,228 → 3,265 | 张三应付 787 元，已收 528 元 |
| 按状态查单 | 2 → 2 | 2,129 → 2,195 | 待付款 4 笔，合计 826 元 |
| 客户查单 | 2 → 2 | 2,123 → 2,242 | 上海金卡客户张三，3 笔有效订单 |
| 新增客户并开单 | 5 → 5 | 4,416 → 4,595 | 周小雨，89 元，停在核对页 |
| 多商品下单 | 3 → 2 | 2,642 → 1,758 | 订单 #1019，577 元，待付款 |
| 合计 | 21 → 18 | 20,216 → 17,899 | 七项通过 |

表单操作从已打开的空白表单开始。打开表单的准备步骤前后均为 3 次调用，分别用了 2,541 和 2,624 tokens，另计。多商品下单从订单列表开始，优化后首轮执行 12 步到核对页，第二轮确认。菜单扩充说明后单独复测，表中记录该次结果。用量是每项单次实测，随模型输出和页面数据变化。

</details>

- Token 对比用 `gpt-tokenizer` 的 `o200k_base` 计算。HTML 来自 React 对人类视图内容的静态渲染，包含图标、属性和按钮，不含 CSS、JS 及实验台外框。Markdown 按添加传输用引用和 view 之前的页面正文计算。该比例仅代表这一份页面文本，不能推断完整任务成本。
- 每个指令和页面接口读取各算一次，含初始化的两条指令。成功率是成功的操作占比。平均耗时包含服务端执行、渲染与分词，不含网络、浏览器、示例播放间隔或模型耗时。业务上下文只带回最近两条记录，实验台会在当前页面合并最近的记录。清空记录同时清空统计。
- `npm test` 运行状态、编号、表单、筛选与并发版本测试。`npm run build` 运行类型检查和打包。`npm run preview` 启动含接口的本地预览。单独托管 `dist/` 缺少服务端接口。

## 实现与边界

- [页面定义](../examples/commerce/pages/users.page.ts) 声明用户管理业务。[运行时](../packages/mdui/src/core/runtime.ts) 解析指令并分发给[组件](../packages/mdui/src/components/index.ts)注册的事件。
- [packages/mdui/src/server.ts](../packages/mdui/src/server.ts) 按请求恢复上下文、校验操作并返回页面，同一套中间件用于 Vite 开发和预览。
- [HTML 渲染器](../packages/mdui/src/renderers/html.tsx) 和 [Markdown 渲染器](../packages/mdui/src/renderers/markdown.ts) 读取相同的页面对象。[实验台](../examples/commerce/main.tsx) 负责交互、指令调度与示例回放。

此版本只供本机实验。没有身份鉴别、用户权限隔离和数据库。确认页是流程步骤，操作者可自行确认。接入真实业务前，需要按调用者隔离会话、在服务端执行授权、限制敏感操作并保护日志中的输入数据。

## 文件实验台

运行 `npm run dev:files` 后打开[文件实验台](http://127.0.0.1:5193/files)。无模型也能在 HTML 或 AI 视图中下载模板、选取模板上传、校验数量，再修改标题导出报告。示例仅接受不超过 64 KiB 的 UTF-8 文本，每行一个数字订单号。可以在[原生 HTML 入口](http://127.0.0.1:5193/mdui/view)验证无脚本提交流程。

- 顶部回形针为本次自然语言任务授权一个附件。手动表单选择的文件与 Agent 的附件相互独立。模型可见文件名、引用、大小和操作回执，文件内容由解释器与业务服务交换。请用模拟数据，避免在文件名中包含隐私信息。
- 独立 Agent 服务的 `POST /ai/task` 可以发送含 `request`（任务 JSON）和 `attachment`（一个文件）的 multipart 请求。附件绑定为 `attachment_1`。不带附件时仍发送 JSON。
- 下载由业务服务返回二进制附件。实验台通过与 `clientId` 匹配的 SSE 连接单独传递 `download` 事件，事件的 `bytes` 是供该标签页保存的 Base64 数据。此事件不进入任务历史或公共状态，连接断开后不补发。此机制仅用于本机示例，客户端标识不提供用户认证。
