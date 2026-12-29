# MDUI

**同一个页面，给人渲染 HTML，给 Agent 渲染可操作的 Markdown。**

[English](README.en.md) · [快速运行](#本地启动) · [运行原理图](docs/protocol/mdui-runtime.png) · [协议中心](docs/protocol/README.md) · [开发指南](docs/framework.md) · [实验台与 Agent](docs/playground.md)

假设用户说「把张三的姓名改成张三丰」。人可以在表格里点「编辑」，填写姓名并保存。Agent 可以从 Markdown 找到同一行的 `[编辑](click:4)`，进入编辑页后提交 `submit(3, { name: "张三丰" })`。两条路径都由服务端的页面程序校验并执行。

Agent 通过 HTTP 读写页面，无需启动 Chrome、解析 DOM 或操作屏幕。页面声明、校验规则和业务处理函数都留在服务端。

**接入第三方 Agent**　支持 MCP 的客户端可通过 [mdui-mcp 配置指南](docs/mcp.md)启动 stdio 子进程。Agent 使用固定的 9 个工具阅读和操作页面，MarkdownBrowser 负责解释编号、组装请求和维护会话。

![用户管理页面，左侧是 HTML 表格，中间是带编号操作的 AI 视图，右侧是任务和执行日志](docs/users.png)

## 三个角色

| 组件 | 负责什么 | 从哪里开始 |
| --- | --- | --- |
| **MDUI 服务端** | 运行页面程序、校验请求、执行操作，渲染 HTML 和 Markdown | [框架 API](packages/mdui/README.md) · [服务端示例](examples/commerce/pages/users.page.ts) |
| **MarkdownBrowser 解释器** | 解析引用和字段，管理版本与上下文，组装 HTTP 请求 | [SDK 文档](packages/markdown-browser/README.md) · [无模型示例](docs/protocol/demo.mjs) |
| **Agent 或脚本** | 阅读页面、选择目标、填写业务字段、核对结果 | [Pi Agent](examples/shared/adapters/pi-agent.ts) · [规则脚本](examples/agent.mjs) |

项目将页面语言和服务端处理分别写成两份 **v0.2 协议草案**。借用 Web 的分工来理解，**[MDL](docs/protocol/mdl.md)** 像 HTML，描述页面内容、输入字段与链接。**[MDSP](docs/protocol/mdsp.md)** 像 JSP，规定服务端如何重建页面、处理提交并生成下一页。两者之间使用 HTTP 交换 Markdown 和 JSON。[可选文件扩展](docs/protocol/mdsp.md#24-文件传输可选扩展)支持表单上传和附件下载，继续使用 `click` 和 `submit`。

## 业务接口前缀

当前源码默认使用 `/mdui`，例如 `GET /mdui/page` 和 `POST /mdui/action`。业务路由可以使用 `/ai/customers`、`/menu` 或 `/page`。接入旧服务时将客户端的 `basePath` 设为 `/ai`，MCP 使用 `MDUI_BASE_PATH=/ai`。详见[自定义前缀和升级说明](docs/framework.md#业务接口前缀)。

## 本地启动

建议使用 Node.js 22.19+ 或 24+。手动操作和规则脚本都能在没有模型密钥的情况下运行。

```sh
git clone https://github.com/jenson-zhang-Linghao/mdui.git
cd mdui
npm ci
npm run dev
```

商城和任务中心的所有页面都可[对照两份服务端模板和共享后端](docs/mdx.md#其他示例)。在[订单列表](http://127.0.0.1:5173/orders?view=single)点击「HTML 源码」或「MDL 源码」，对照[HTML 表格](examples/commerce/pages/orders.html.tsx)和[面向 Agent 的逐行列表](examples/commerce/pages/orders.mdl.mdx)。两份模板独立编写，共用[订单数据和事件处理函数](examples/commerce/pages/orders.page.ts)。

打开[订单实验台](http://127.0.0.1:5173/)，试一次完整的改名操作。

1. 在「AI 视图」点「用户管理」，找到 ID 101 的张三，点击这一行的「编辑」。
2. 切换到「原始 MD」，在底部找到 `[3]: action:user.save?id=101 "submit"`。此处的 3 代表本页保存操作，101 是业务记录 ID。
3. 切回「AI 视图」，点姓名字段，填写「张三丰」后保存。检查人类视图的用户行、AI 视图和控制台回执。整个表单一次提交。

也可以在另一个终端运行 `node examples/agent.mjs 101 查询`。脚本从自己的初始页开始，实验台标签页里的修改不会自动出现在另一个客户端。

| 想试什么 | 运行方式 |
| --- | --- |
| MarkdownBrowser 与跨域 iframe 双向操作 | 运行 `npm run dev:bridge`，打开[宿主工作台](http://127.0.0.1:5210/)。[示例](examples/bridge/README.md) · [Bridge 协议](docs/protocol/bridge.md) |
| 纯 AI 应用和 CLI 预览 | 运行 `npm run build:inventory` 和 `npx mdui serve ./examples/inventory/dist/ai/inventory.mjs`，另开终端运行 `node examples/inventory/client.mjs`。[库存盘点示例](examples/inventory/README.md) |
| 打包并独立运行第三方应用 | 运行 `npm run build:crm` 和 `npm run start:crm`，打开[客户管理](http://127.0.0.1:5194/ai/crm/view)。[CRM 示例](examples/crm/README.md) · [模块规范](docs/framework.md#第三方应用模块) |
| 无浏览器、无模型的端到端示例 | 在仓库运行 `npm run build:framework` 和 `node docs/protocol/demo.mjs`。脚本在本机临时端口启动服务，读取台灯状态、切换并断言结果 |
| 上传文件、下载模板和带参数导出 | 运行 `npm run dev:files`，打开[文件实验台](http://127.0.0.1:5193/files)。[服务端源码](examples/files/app.ts) · [解释器用法](packages/markdown-browser/README.md#文件传输) |
| 待办、日期字段和自定义渲染 | 运行 `npm run dev:tasks`，打开[待办工作台](http://127.0.0.1:5174/tasks) |
| 纯 HTML 表单 | 订单服务启动后打开 [HTML 业务页](http://127.0.0.1:5173/mdui/view)，关闭 JavaScript 也可提交 |
| 自然语言任务 | 在 Agent 进程配置 `DEEPSEEK_API_KEY`。[查看进程、任务接口与用量说明](docs/playground.md#pi-agent-与-deepseek) |

自然语言任务会将用户指令、页面正文和简短历史发送给模型服务，可能产生费用。请使用模拟数据。

## 从 Markdown 提交表单

同一次操作，服务端、模型和 HTTP 接口各自看到什么？下面截取实验台编辑页的关键行，省略部分字段并缩短 `view`。

**① 服务端生成 MDL 原文**

```md
# 编辑用户
/users · v3 · view=ctx_edit

用户 ID 101
:::form edit
[name:text] 姓名 = "张三" (必填)
[保存][3]
:::

[3]: action:user.save?id=101 "submit"
```

**② 解释器向 Agent 提供正文**

```md
# 编辑用户
/users · v3

用户 ID 101
:::form edit
[name:text] 姓名 = "张三" (必填)
[保存](submit:3)
:::
```

**③ Agent 选择编号和字段，解释器发送 `POST /mdui/action`**

```json
{
  "version": 3,
  "view": "ctx_edit",
  "action": "user.save",
  "params": { "id": "101" },
  "fields": { "name": "张三丰" }
}
```

解释器从引用定义取得 `action` 和 `params`，从当前页取得 `version` 和 `view`。服务端恢复页面，核实操作确实指向用户 101，校验姓名，执行保存，再返回回执和新页面。下一步必须使用新页面的编号。

在 MDL v0.2 中，`:::form edit` 到 `:::` 限定保存操作可提交的字段。打开「新增订单 → 选择商品」可以看到[同页双表单](docs/protocol/mdl.md#31-表单容器)。搜索和确认数量分别提交，解释器和服务端都会拒绝跨表字段。请求无需额外的 `form` 参数。

[逐条查看 HTTP 报文](docs/protocol/example.md) · [阅读解释器规则](docs/protocol/mdl.md) · [了解服务端执行流程](docs/protocol/mdsp.md) · [验证兼容性](docs/protocol/conformance.md)

## 在自己的项目中使用

请安装带作用域的框架包 `npm install @linghao-ai/mdui`。无作用域的 `mdui` 属于另一个项目。

| npm 包 | 适用场景 |
| --- | --- |
| [@linghao-ai/markdown-browser](https://www.npmjs.com/package/@linghao-ai/markdown-browser) | 已有兼容的业务服务，只需客户端解释器。零运行时依赖 |
| [@linghao-ai/mdui](https://www.npmjs.com/package/@linghao-ai/mdui) | 编写页面、挂载服务端中间件。按需添加 React HTML 渲染、MDX 模板或调试面板 |
| [@linghao-ai/mdui-mcp](https://www.npmjs.com/package/@linghao-ai/mdui-mcp) | 使用 `npx -y @linghao-ai/mdui-mcp@0.2.0` 启动 stdio 服务，支持[按会话配置认证](packages/mdui-mcp/README.md) |

连接运行中的订单演示，先执行 `npm install @linghao-ai/markdown-browser`，将以下代码保存为 `client.mjs`，运行 `node client.mjs`。

```js
import { MarkdownBrowser, parseLine } from '@linghao-ai/markdown-browser'

const browser = new MarkdownBrowser({ url: 'http://127.0.0.1:5173' })
await browser.open('/users')
await browser.submit({ query: '101' })

const row = browser.markdown.split('\n').find(line => line.startsWith('101 张三 '))
if (!row) throw Error('未找到目标用户')
const edit = parseLine(row).find(t => t.kind === 'click' && t.label === '编辑' && !t.blocked)
if (!edit) throw Error('当前不可编辑')
const reply = await browser.click(edit.ref)
if (!reply.ok) throw Error(reply.message)
console.log(browser.markdown)
```

MarkdownBrowser 0.4.0 支持按实例配置 [`headers` 和 `fetch`](packages/markdown-browser/README.md#自定义请求头和-fetch)。接入已有登录系统时，可由可信宿主[按任务传入业务凭证](docs/playground.md#为每个任务传入业务凭证)。

MarkdownBrowser 也支持[分步填写](packages/markdown-browser/README.md#分步填写)。用 `fill`、`select`、`clear` 和 `reset` 在本地编辑，最后通过 `submit` 一次提交当前表单。

要接入自己的业务，先看[从零声明一个应用](docs/framework.md#从零声明一个应用)、[服务端 MDX 模板](docs/mdx.md)和[完整的客户端与服务端示例](docs/protocol/demo.mjs)。从旧包升级可查阅[迁移要点](packages/mdui/README.md#从-07-升级到-08)。

## 单独运行 Agent

业务服务和 Agent 是独立进程。默认订单实验台使用 5173 和 5180。业务服务运行时，以下命令可在没有图形浏览器的环境下读取页面。

```sh
npm run build:agent
node dist-agent/agent.mjs http://127.0.0.1:5173
```

只给 URL 会输出精简 Markdown。追加带引号的任务会调用模型。详见[独立部署与任务接口](docs/playground.md#单独运行-agent)。

## 无共享存储部署

业务实例用客户端提交的 `view` 恢复页面状态，重新运行页面程序。各实例需部署相同代码和确定性的初始数据，配置相同的 `MDUI_VIEW_KEY`（32 个随机字节的 Base64 编码）。演示默认使用临时密钥，业务服务重启后旧上下文可能失效。使用 npm 版 0.8.1 或更早版本时，请参阅[密钥配置与迁移](packages/mdui/README.md#旧项目迁移)。

这里的无状态指**服务实例无需共享页面会话**。每个客户端独立演进，旧上下文可被重放。示例仅供本机演示，未提供生产身份认证、跨用户持久化或全局防重放。真实业务仍需独立授权、幂等处理和并发控制。[部署边界](docs/protocol/mdsp.md#5-无共享页面存储的多实例模式) · [跨进程测试](tests/stateless.test.ts)

## 开发和验证

| 命令 | 用途 |
| --- | --- |
| `npm test` | 编译工作区并运行本地测试，包括协议报文、多实例和模拟模型 |
| `npm run build` / `npm run build:tasks` | 类型检查并构建两个实验台 |
| `npm run build:browser` / `npm run build:agent` | 独立构建解释器或 Agent |
| `npm run test:package` | 在临时项目中安装并验证两个 npm 包 |
| `npm run verify:ai` | 调用真实模型验证演示任务，可能产生费用 |

[实验台详细指南](docs/playground.md) · [协议中心](docs/protocol/README.md) · [框架接入指南](docs/framework.md) · [包源码](packages/) · [测试](tests/)
