# MDUI Bridge Protocol v1

Bridge 连接宿主页面与另一个源的 iframe。推荐由宿主持有一个 MarkdownBrowser，处理 Agent 和人的业务请求。iframe 接收宿主挑选的展示数据，向宿主报告操作。两端无需共享 DOM、Cookie 或 sessionStorage。

[运行完整示例](../../examples/bridge/README.md) · [宿主源码](../../examples/bridge/host.ts) · [第三方应用源码](../../examples/bridge/app.ts) · [消息类型](../../packages/mdui/src/bridge-protocol.ts)

![宿主 MarkdownBrowser 和跨域 CRM 已同步到版本 3](bridge.png)

## 数据如何流动

```mermaid
sequenceDiagram
    participant F as 跨域 CRM
    participant H as 宿主 Bridge
    participant B as MarkdownBrowser
    participant S as MDUI 服务
    F->>H: ready 公告
    H->>F: hello
    F->>H: ready 回应
    H->>F: init
    F->>H: result
    H->>B: session.run(b => b.read())
    B->>S: GET /ai/crm/page
    S-->>B: MDL 与页面上下文
    H->>F: sync 路径、版本和展示数据
    F-->>H: result
    F->>H: action 打开登记页，版本 1
    H->>B: 校验版本并从当前页解析 click 编号
    B->>S: POST /ai/crm/action
    S-->>B: 操作回执与新页面
    H->>F: sync 登记页，版本 2
    F-->>H: result
```

HTTP 保持 [MDSP](mdsp.md) 约定。打开新页、刷新已有上下文、点击、提交和返回仍由 MarkdownBrowser 处理。跨域的只有消息，示例里所有业务 HTTP 请求都由宿主发往自己的源。Agent 在 Node 中独立运行时可继续直接使用 MarkdownBrowser，无需 iframe。若需要把远端 Agent 的结果显示在网页，由宿主自己的通信通道接收结果，再通过 `host.sync` 发送经过筛选的数据。

## 宿主接入

先挂载 iframe，再创建 Bridge。配置可信的第三方应用源。示例中的业务服务挂在宿主的 `/ai/crm`。

```ts
import { MarkdownBrowser } from '@linghao-ai/markdown-browser'
import { createHostBridge, connectMarkdownBrowser } from '@linghao-ai/mdui/bridge'

const iframe = document.querySelector('iframe')!
const host = createHostBridge({
  iframe, appCode: 'crm', origin: 'https://crm.example.com', timeoutMs: 5000,
})
const browser = new MarkdownBrowser({ url: location.origin, basePath: '/ai/crm' })
const session = connectMarkdownBrowser(host, browser, {
  actions: {
    openCustomers: b => b.open('/customers'),
    back: b => b.back(),
  },
  onError: error => console.error(error.message),
})
host.on('resize', ({ height }) => { iframe.height = String(Math.min(height, 720)) })
iframe.src = 'https://crm.example.com/embedded'
await host.ready()
await host.init({ company: '星河商贸' })
await session.run(b => b.read())
await session.run(b => b.open('/customers'))
```

- **业务操作**使用 `session.run(b => ...)`。回调收到原始 SDK 实例，可以调用 `open`、`read`、`click`、`fill`、`select`、`reset`、`clear`、`execute`、`submit` 或 `back`。一次回调结束后同步一次，返回原始结果。表单可先在本地填写，再一次提交。
- **来自 iframe 的操作**使用 `actions` 逐项授权。宿主根据业务规则检查字段、路径和权限，再用当前 MDL 的操作编号执行。SDK 将这些操作与宿主调用串行排队，在出队时比较页面版本。未知操作和旧版本进入 `onError`。不要把外部字符串直接当作方法名、URL 或任意 HTTP 请求执行。
- **展示数据**默认只有 `path`、`title` 和 `version`。可以用 `project(page)` 返回额外的 `data`。按应用需求选择字段，避免发送完整模型输入、原始回执、文件、认证头或 MDSP 的 `view`。不要把 JSON 数据拼成 HTML。
- **恢复与错误**直接调用原始 browser 不触发自动同步。可以在成功读取后调用 `session.sync()` 重发当前展示数据，该方法不发业务请求。业务调用抛出的错误由 `run` 返回的 Promise 传递，服务端校验失败需检查 `receipt.ok`。页面投递失败走 `onError`，SDK 不重试已经完成的业务写入。示例在新的 `ready` 事件中重新初始化 iframe 并同步已有页面。
- **生命周期**在卸载时调用 `host.destroy()`。只想移除 MarkdownBrowser 绑定时用 `session.dispose()`。每个 iframe 同时使用一个宿主 Bridge 和一份绑定。

## 第三方应用接入

应用在 iframe 中创建 Bridge，配置明确的宿主源。先注册指令，再调用 `ready()`。在收到初始同步后启用业务按钮。

```ts
import { createAppBridge } from '@linghao-ai/mdui/bridge'

const app = createAppBridge({ appCode: 'crm', origin: 'https://platform.example.com' })
let version = 0
const open = document.querySelector('button')!
open.disabled = true
app.on('init', ({ company }) => { document.title = String(company) })
app.on('sync', page => {
  if (page.version < version) throw Error('页面已过期')
  version = page.version
  document.querySelector('h1')!.textContent = page.title ?? page.path
  open.disabled = page.path !== '/'
  app.emit('change', { path: page.path, version })
})
open.onclick = () => app.emit('action', { action: 'openCustomers', version })
app.on('destroy', () => { open.disabled = true })
app.ready()
```

页面路由由各应用负责。宿主的 `host.open('/customers')` 直接调用 iframe 的 `open` 处理函数，仅在对方注册该指令时可用。在 MarkdownBrowser 模式下使用 `session.run(b => b.open('/customers'))` 完成服务端导航，再用 `sync` 呈现结果。避免把 `navigate` 或 `change` 通知再次转成业务写入。

## 消息格式

使用 `window.postMessage` 传递普通对象。以下为宿主下发的页面快照。

```json
{
  "protocol": "mdui-bridge",
  "version": "1",
  "appCode": "crm",
  "sessionId": "f3b464abdbc8468f98c73ca4c5f2eb49",
  "requestId": "e09f43aa32514d93ab907efc636978ae",
  "type": "mdui:sync",
  "payload": {
    "path": "/customers",
    "title": "客户登记",
    "version": 3,
    "data": { "names": ["林晓", "周宁", "苏杭"] }
  }
}
```

顶层 `version` 是协议字符串，`payload.version` 是页面正整数版本。会话 ID 仅标识 iframe 实例，与 MDSP 的 `view` 相互独立。消息和会话 ID 使用 1 至 128 个字母、数字、下划线或连字符。SDK 生成 128 位随机 ID。业务页面路径使用 MDUI 站内路由语法。

| 消息类型 | 方向 | 载荷或语义 |
| --- | --- | --- |
| `mdui:hello` | 宿主 → 应用 | 探测当前窗口，`sessionId` 为空串，`payload` 为 `{}` |
| `mdui:ready` | 应用 → 宿主 | 就绪公告或握手回应，`{}` |
| `mdui:init` | 宿主 → 应用 | 公开初始化数据对象 |
| `mdui:open` | 宿主 → 应用 | `{ path }` |
| `mdui:back`、`mdui:refresh` | 宿主 → 应用 | `{}` |
| `mdui:sync` | 宿主 → 应用 | `{ path, version, title?, data? }` |
| `mdui:highlight`、`mdui:focus` | 宿主 → 应用 | `{ ref }`，正整数。高亮允许传 null 取消 |
| `mdui:result` | 应用 → 宿主 | 同请求 ID，`{ ok: true, value }` 或 `{ ok: false, error }` |
| `mdui:navigate`、`mdui:change` | 应用 → 宿主 | 页面位置或展示变化，载荷同 sync |
| `mdui:action` | 应用 → 宿主 | `{ action, version, data? }`，宿主授权的业务操作 |
| `mdui:resize` | 应用 → 宿主 | `{ height, width? }`，正整数像素 |
| `mdui:error` | 应用 → 宿主 | `{ message }`，可公开的错误说明 |
| `mdui:destroy` | 任一方 → 对方 | `{}`，通知清理，不等待回复 |

### 握手、重放与异常

1. 应用生成会话 ID。调用 `app.ready()` 时发送公告，公告的请求 ID 等于会话 ID。宿主收到新公告或尚未连接时调用 `host.ready()`，发送带随机请求 ID 的 hello。已就绪应用用 ready 回应并回显请求 ID。宿主匹配后才接受会话。两种加载顺序均可使用。
2. SDK 按精确的 HTTP(S) 源、对端窗口、协议、版本、应用标识、会话和消息类型过滤。发送时指定确切的 `targetOrigin`。无效入站消息被忽略。业务载荷限普通 JSON，深度最多 16，节点与键值字符串长度合计最多 65536。拒绝循环、二进制、非有限数和 `__proto__` 键。
3. 宿主指令返回 Promise。应用通过 `app.on` 为每个指令注册一个处理函数，可异步返回 JSON，无返回值对应 null。处理函数抛错或未注册时返回失败结果。两端的 `on` 都返回退订函数。应用事件由 `app.emit` 发出，不等候 RPC 回复。
4. 应用忽略执行中的重复请求，并缓存最近 128 条结果供相同请求 ID 重放。宿主忽略最近 128 条重复事件。业务后端仍需自行做授权、幂等和事务校验。默认握手和每条指令各自超时 5 秒，超时不代表业务撤销。新会话完成握手或 Bridge 销毁时，旧的等待请求会失败。
5. 应用页面的 CSP 需通过 `frame-ancestors` 明确允许宿主，宿主通过 `frame-src` 允许应用源。宿主和应用使用独立可信源，生产环境使用 HTTPS。保留原生 `/mdui/view` 的同源策略。第三方应用应提供自己的嵌入入口，勿将带认证信息的服务直接向任意源开放。
