# @linghao-ai/mdui

服务端用一份页面声明生成 HTML 表单和可操作的 Markdown。HTTP 客户端携带页面上下文，服务端按请求恢复状态并运行事件处理函数。

## 安装与运行

```sh
npm install @linghao-ai/mdui
```

包使用 ESM，内含 TypeScript 声明。核心和 Node 会话共用 `@linghao-ai/markdown-browser` 的协议模块，无需 React 或模型 SDK。将以下代码保存为 `lamp.mjs`，运行 `node lamp.mjs`。

```js
import { defineRoutes, definePage, defineApp, executeBatch } from '@linghao-ai/mdui'
import { createSession } from '@linghao-ai/mdui/server'

const manifest = defineRoutes({ '/': { title: '首页' }, '/lamp': { title: '台灯' } })
const lamp = definePage({
  path: '/lamp', title: '台灯', initialState: () => false,
  onOpen: state => ({ state, message: '打开' }),
  onBack: state => ({ state, message: '返回' }),
  render: (state, { Table, Button }) => Table({
    title: '设备', data: [{ id: 7 }], page: 1, pageSize: 1, toolbar: [],
    columns: [{ label: '状态', cell: () => state ? '已点亮' : '已关闭' }],
    actions: () => [Button('切换', () => ({ state: !state, message: '成功' }))],
    onPage: () => ({ state, message: '翻页' }),
  }),
})
const app = defineApp({ manifest, initialState: lamp.initialState, pages: { '/lamp': lamp.describe } })
const session = createSession(app)
const result = await executeBatch(session, session.snapshot.version, ['台灯', '#7/切换'], '示例')
console.log(result.status, session.snapshot.markdown)
```

## 第三方应用打包

用 `defineModule({ code, name, version, createApp })` 默认导出模块，工厂接收宿主上下文并返回 `defineApp(...)`。在 Vite 中配置 `mdui({ entry: './src/mdui.ts', build: { fileName: 'crm.mjs', singleFile: true } })`，将 Vite 自身的 `build.outDir` 设为 `dist/web`。`vite build` 额外输出 `dist/ai/crm.mjs`，仅将 Web 目录公开。

只有服务端入口时，在插件的 `build` 中设置 `aiOnly: true`，无需 `index.html`。本包提供 `mdui` 命令。安装到本地项目后运行 `npx mdui serve ./dist/ai/crm.mjs --base-path /ai/crm`，通过 `http://127.0.0.1:4173/ai/crm/page` 验证 Markdown。可用 `--port` 更改端口，用 `--context ./context.json` 注入 JSON 对象。仅加载可信模块，导入会执行代码。

Node 宿主可从 `@linghao-ai/mdui/server` 导入 `createModuleMiddleware`，用 `createModuleMiddleware(crm, { context, basePath: '/ai/crm' })` 校验模块并挂载。默认页面作用域为 `code@version`。服务端需要兼容的 MDUI 运行时，执行已编译模板无需 Vite 或 MDX 编译器。参阅[模块规范](https://github.com/jenson-zhang-Linghao/mdui/blob/main/docs/framework.md#第三方应用模块)和[完整 CRM 示例](https://github.com/jenson-zhang-Linghao/mdui/tree/main/examples/crm)。

## 跨域 iframe 桥接

`@linghao-ai/mdui/bridge` 提供 `createHostBridge`、`createAppBridge` 和 `connectMarkdownBrowser`。宿主通过 `session.run(b => b.open('/customers'))` 发起业务导航，iframe 通过 `app.emit('action', { action, version, data })` 报告业务意图。宿主只执行显式注册的操作，页面版本和请求队列由同一个 MarkdownBrowser 管理。无需共享 Cookie、页面上下文或 DOM。详见 [Bridge 协议](https://github.com/jenson-zhang-Linghao/mdui/blob/main/docs/protocol/bridge.md) 和 [双端示例](https://github.com/jenson-zhang-Linghao/mdui/tree/main/examples/bridge)。

## 业务接口前缀

MDUI 0.10.0 默认挂载在 `/mdui`。可用 `createMiddleware(app, { basePath: '/crm/api' })` 更改。中间件在挂载时检查业务路由与前缀是否冲突。默认允许 `/ai/customers`、`/menu`、`/page` 等业务路径。服务端生成的原生表单和样式链接自动使用所选前缀。

MarkdownBrowser、React 和 MCP 需要配置相同前缀。旧部署可以显式选择 `/ai`。参阅[完整配置和升级步骤](https://github.com/jenson-zhang-Linghao/mdui/blob/main/docs/framework.md#业务接口前缀)。

## 按需接入

| 入口 | 用途 | 额外依赖 |
| --- | --- | --- |
| `@linghao-ai/mdui` | 页面、路由、应用、批处理和 Markdown 增量 | 无 |
| `@linghao-ai/mdui/bridge` | 宿主与跨域 iframe 的消息、回执和 MarkdownBrowser 同步 | 浏览器，无需 React |
| `@linghao-ai/mdui/server` | `createSession`、`createMiddleware`、`createModuleMiddleware`、SSE | Node.js，TS 项目使用 `@types/node` |
| `@linghao-ai/mdui/ssr` | `createHtmlRenderer`、`createHuman` | React、React DOM 19.2、lucide-react 1.91 |
| `@linghao-ai/mdui/react` | `ServerView`、`FrameView`、`useGuiSession` | React 19.2、lucide-react 1.91 |
| `@linghao-ai/mdui/devtools` | `AgentView`、`Console`、`Metrics` | 同 React 入口 |
| `@linghao-ai/mdui/style.css` | 可选的全局页面和组件样式 | 支持 CSS 的打包工具 |
| `@linghao-ai/mdui/mdx` | `compileTemplate`、`escapeData` | 编译自定义模板需 @mdx-js/mdx 3.1 |
| `@linghao-ai/mdui/vite` | `mdui` 构建 Node 模块，挂载开发和预览中间件，编译 .mdl.mdx 和 .ai.mdx | Vite 7.3，编译模板需 MDX |

需要 HTML 时安装 `react@^19.2 react-dom@^19.2 lucide-react@^1.91`，在入口引入 `import '@linghao-ai/mdui/style.css'`。在 Vite 配置中从 `@linghao-ai/mdui/vite` 导入 `mdui`，配置 `plugins: [mdui({ middleware: () => createMiddleware(app) })]`。中间件仅允许本机同源 HTTP 访问。业务服务按请求重建页面。多实例使用相同的初始化代码与 `MDUI_VIEW_KEY`（32 字节的 Base64 密钥），不配置时使用临时密钥。客户端携带的旧上下文可重复使用，真实写入仍需授权和幂等校验。可按需注入 `metrics` 统计用量。Agent 独立运行，通过 `GET /mdui/page` 和 `POST /mdui/action` 操作业务页面。

`GET /mdui/view` 返回带版本号的 HTML 文档，表单提交到 `POST /mdui/ui-action`。后端完成校验和处理后返回新 HTML。AI 使用 `GET /mdui/page` 和 `POST /mdui/action` 读写 Markdown。AI 提交 `{ view, version, action: "user.save", params: { id: "101" }, fields: { role: "编辑员" } }`，原生表单自动携带隐藏的 view。外部写入需应用自己管理事务。

自定义主题时从 `@linghao-ai/mdui/ssr` 导入 `createHuman` 和 `createHtmlRenderer`，传入 `createMiddleware(app, { html: createHtmlRenderer(createHuman(theme)) })`。纯 Node 会话可省略 HTML 渲染器。调试工具使用 `useGuiSession(onError)`，快照包含 Markdown、操作信息和日志。人类视图通过 `<ServerView send={send}/>` 独立读取 HTML。旧的客户端 MDX 模式和渲染回传接口已移除。

需要 Bearer 认证时，为每个会话创建一个稳定的 Fetch 函数 `request`，在其中设置 Authorization、限制目标地址并指定 `credentials: "omit"`。将同一个函数传给 `useGuiSession(onError, request)` 和 `<ServerView send={send} fetch={request}/>`。独立使用时，`<FrameView fetch={request}/>`、`createPageActions(request)` 和 `post(path, data, request)` 也接受该函数。省略时沿用原生 fetch。

默认模板已编译。Vite 中可直接导入可信的 `*.mdl.mdx` 或 `*.ai.mdx`，在 tsconfig 的 `types` 列表中加入 `@linghao-ai/mdui/mdx/types`。Node 直接运行的路由和 Vite 配置需预先用 `compileTemplate(source, path)` 生成 ESM 文件，生成代码会引用 `@linghao-ai/mdui/mdx/jsx-runtime`。

## 动作身份

- `[role:select]` 声明参数，`[保存](submit:3)` 表示将表单和操作 3 一起提交，`[取消](click:4)` 表示点击操作 4。独立客户端可使用 `@linghao-ai/markdown-browser` 的 `MarkdownBrowser`，调用 `browser.submit(3, { role: "编辑员" })` 或 `browser.click(4)`。原有的 `@linghao-ai/mdui/protocol` 继续导出底层解析函数。单次写操作必须携带读取时的版本。遇到版本冲突或编号失效时重新读取快照。
- `#7/切换` 按真实行 ID 定位。表格使用数据的 `id`，弹窗明细使用 `rowId`。名称和别名里的数字不能代替 ID。
- 动态控件若会复用名称、类型和位置，应在最后一个选项参数中指定稳定的业务 ID，例如 `Button('保存', save, { id: 'save-draft' })`。编辑不同对象时设置弹窗的 `target`。框架无法从相同的视图数据推断回调语义已变化。
- 批次会在确认步骤或声明了 `batchBoundary` 的动作处停止。失败前已成功的动作保留在 `receipts` 中。

## 组件树与自定义组件

在 `definePage` 的 `render` 中，使用 `Page`、`Section`、`Row`、`Text`、`Badge` 组合视图，按需加入 `Input`、`Select`、`Quantity`、`Button` 或 `Custom`。以下示例可以单独保存为 `devices.mjs` 运行。

```js
import { defineApp, defineComponent, definePage, defineRoutes, executeBatch } from '@linghao-ai/mdui'
import { createSession } from '@linghao-ai/mdui/server'

const status = defineComponent({
  name: 'Status', actions: [],
  renderAI: ({ value }) => '当前状态 ' + value,
  renderHuman: ({ value }) => value,
})
const manifest = defineRoutes({
  '/': { title: '首页' }, '/devices': { title: '设备' },
}, { components: [status] })
const devices = definePage({
  path: '/devices', title: '设备', initialState: () => false,
  onOpen: state => ({ state, message: '打开' }),
  onBack: state => ({ state, message: '返回' }),
  render: (state, { Page, Section, Row, Custom, Button }) => Page({
    title: '设备', children: [
      Section({ title: '客厅', children: [
        Row({ rowId: 7, title: '台灯', children: [
          Custom('Status', { label: '灯光', value: state ? '已点亮' : '已关闭' }),
          Button('切换', () => ({ state: !state, message: '成功' })),
        ] }),
      ] }),
    ],
  }),
})
const app = defineApp({ manifest, initialState: devices.initialState, pages: { '/devices': devices.describe } })
const session = createSession(app)
await executeBatch(session, 1, ['设备', '#7/切换'], '示例')
console.log(session.snapshot.markdown)
```

- 每个自定义组件可声明 `actions: []`、`['click']` 或 `['fill']`。有动作时在 `Custom(name, props, handler)` 传入处理函数。多动作可在同一行组合多个控件。
- `renderHuman` 接收组件属性，返回 React 可渲染内容。原生输入框使用 `name={inputName}`，按钮使用 `<button {...buttonProps}>`。使用 `createHuman({ components: manifest.components })` 绑定注册表。服务端专用的业务处理函数留在页面中。
- `renderAI` 返回非空单行文本，框架统一转义并生成字段或链接。自定义 MDX 模板用 `<Tree />` 输出组件树，再用 `<Navigation />` 输出导航。
- `validate(value, props)` 在服务端处理动作之前执行，支持异步；返回 `false` 或抛错会终止当前动作。附加数据放入 `props.data`，只传可公开的 JSON。
- 也可通过 `defineApp({ components: [...] })` 追加组件，使用返回的 `app.manifest` 渲染。自行包装页面时转发注册表，例如 `(state, components) => page.describe(state, components)`。
- 0.2 新增 `page.kind === 'tree'`。原有列表与弹窗入口保持可用，处理联合类型的代码可用 `isDialog(page)` 判断弹窗。

## 语义字段与动作

从 0.3 起，页面可使用 `Field` 描述业务值及约束，使用 `Action` 声明业务操作。服务端页面无需导入 React 或注册日期控件。以下示例可在 Node 中直接运行。

```js
import { defineRoutes, definePage, defineApp, executeBatch } from '@linghao-ai/mdui'
import { createSession } from '@linghao-ai/mdui/server'

const manifest = defineRoutes({
  '/': { title: '首页' }, '/delivery': { title: '配送' },
})
const delivery = definePage({
  path: '/delivery', title: '配送', initialState: () => '',
  onOpen: state => ({ state, message: '打开' }),
  onBack: state => ({ state, message: '返回' }),
  render: (state, { Page, Field, Action }) => Page({
    title: '配送', children: [
      Field({
        name: 'deliveryDate', type: 'date', label: '配送日期', value: state,
        min: '2028-02-01', max: '2028-03-31',
        onChange: date => ({ state: date, message: date ? '已安排' : '已清空' }),
      }),
      Action({
        name: 'resetDate', label: '恢复默认日期',
        disabled: state === '2028-03-01' && '已是默认日期',
        onExecute: () => ({ state: '2028-03-01', message: '已恢复' }),
      }),
    ],
  }),
})
const app = defineApp({ manifest, initialState: delivery.initialState, pages: { '/delivery': delivery.describe } })
const session = createSession(app)
await executeBatch(session, 1, ['配送', ['deliveryDate', '2028-02-29']], '示例')
console.log(session.snapshot.markdown)
```

| type | 业务回调收到的值 | 支持的约束 |
| --- | --- | --- |
| `date` | YYYY-MM-DD 字符串 | 真实日历日期、min、max |
| `text` | 字符串 | maxLength，最多 40 个字符 |
| `enum` | 枚举字符串 | options 列表 |
| `integer`、`number` | 数值 | min、max，整数还需满足安全整数范围 |
| `boolean` | 布尔值 | 传入字符串 `"true"` 或 `"false"` |

`required: true` 禁止清空。可选字段通过 `fields` 中的空字符串清空，日期、文本和枚举回调收到空字符串，数字和布尔回调收到 `null`。服务端先检查内置约束，再调用可选的 `validate(value)`，通过后才调用 `onChange`。校验支持异步，返回 `false` 或抛错都会拒绝写入。跨字段和提交时的业务校验由应用处理。

- 人类端可通过 `createHuman({ fields: { date: MyDateInput }, actions: { resetDate: MyReset } })` 替换渲染器。字段渲染器接收 `field`、当前字符串 `value`、表单控件 `name` 及可选的清空按钮属性 `clearButton`，可以组合 `@linghao-ai/mdui/react` 的 `DefaultField`。组件树的动作渲染器按名称注册，将 `buttonProps` 传给按钮。
- AI 端由框架生成业务名、类型、标签、当前值和约束。行内字段自动追加 `.行ID`，例如 `plannedDate.4`。使用 `defineRoutes(entries, { aiFields: { date: ({ value }) => value || '未安排' } })` 单独定制值文本。自定义输出会转义，不会增加动作编号。
- `name` 使用以英文字母或下划线开头的稳定标识，可包含数字、点和短横线，最长 80 个字符，保留字为 `back`。批次支持名称、可见标签和行限定符，如 `#7/deliveryDate`。同一表单内最终字段名必须唯一。无容器时按整页检查。
- 原有 `defineComponent`、`Custom`、`Button` 等继续可用。自定义执行器可以通过 `controlAction(control)` 判断该发出 `fill` 还是 `click`。

## 控件状态

从 0.4 起，控件可以保持可见并说明当前为何不能操作。上面的配送示例恢复默认日期后，AI 会看到 `[恢复默认日期](click:2)（暂不可用 · 已是默认日期）`。React 和 AI 面板均禁用该按钮，服务端拒绝重复执行。改变日期后，下一份快照自动恢复按钮。

| 属性 | 可用位置 | 示例 |
| --- | --- | --- |
| `disabled` | `Button`、`Action`、字段、`Custom`、路由 | `Button('添加', add, { disabled: !title.trim() && '请填写任务内容' })` |
| `busy` | 同上，由应用提供处理状态 | `busy: saving && '正在提交'` |
| `readOnly` | `Field`、`Input`、`Select`、`Quantity`、自定义输入 | `readOnly: '编号由系统生成'` |
| `disabledOptions` | `Field` 的 `enum`、`Select` 的第五个参数 | `disabledOptions: { 加急: '超出配送范围' }` |

前三个属性接收布尔值或原因字符串，优先级为 `busy`、`disabled`、`readOnly`。传入 `false`、空字符串或省略表示不启用该状态。选项限制以选项原值为键，已选值可以展示，但不能再次写入。必填枚举或普通下拉框的所有选项都被限制时，整个控件禁用。

- `visibleControls(page)` 包含全部可见编号。`availableControls(page)` 仅列出可操作控件。`controlState(c)` 返回 `enabled | disabled | busy | readOnly`，`controlHint(c)` 返回提示或 `undefined`。可用 `isAvailable(c)` 和 `optionReason(c, value)` 判断可用性。
- 自定义 React 字段会收到 `disabled`、`readOnly` 和 `disabledOptions`。不可写时不提供 `clear`。自定义动作会收到 `disabled` 和 `busy`。AI 文本由框架追加状态与原因。
- 单条命令和批次每一步均检查当前状态，禁止的操作返回 400，不调用该控件的处理函数。先填字段再点击刚启用的按钮可在同一批完成。版本冲突仍返回 409。
- 处理状态由业务数据决定，框架不会自动跟踪异步请求。省略不应公开的控件，并在业务端校验权限和提交条件。

## 表单容器

在 `definePage` 的 `render` 中，从第二个参数取出 `Page`、`Form`、`Input` 和 `Button`。以下片段展示同页查询和编辑，两个表单都使用 `name`。

```ts
return Page({ title: '客户', children: [
  Form({ name: 'search', children: [
    Input('关键词', state.query, setQuery, { name: 'name' }),
    Button('查询', search, { id: 'customer.search', submit: true }),
  ] }),
  Form({ name: 'edit', children: [
    Input('姓名', state.name, setName, { name: 'name', required: true }),
    Button('保存', save, { id: 'customer.save', submit: true }),
  ] }),
] })
```

`Form` 可包含 `Section` 和 `Row`，不可嵌套其他表单。每个表单至少声明一个提交操作。`Button` 和 `Action` 用 `submit: true` 声明提交，普通点击不传字段。不同表单的提交操作须能通过业务动作和固定参数唯一定位。自定义 HTML 字段渲染器应将 `form` 属性和字段名一起传给原生输入控件，以支持无脚本提交。

## 文件上传与下载

可选文件扩展复用 `click` 和 `submit`。在表单内用 `Field` 声明文件，在 `Action` 的提交处理器中按业务名读取。普通字段仍通过 `onChange` 写入请求草稿。

```ts
Form({ name: 'check', children: [
  Field({ type: 'file', name: 'attachment', label: '订单号文件',
    required: true, accept: '.txt', maxBytes: 65536 }),
  Action({ name: 'orders.check', label: '上传并校验', submit: true,
    async onExecute(files) {
      const file = files.get('attachment')!
      const lines = (await file.text()).trim().split(/\r?\n/)
      if (!lines.every(v => /^\d{1,20}$/.test(v))) throw Error('订单号格式错误')
      return { state: { ...state, count: lines.length }, message: '已校验' }
    },
  }),
] })

Action({ name: 'orders.template', label: '下载模板', onExecute: () => ({
  state, message: '订单模板',
  download: new File(['1001\n1002\n'], '订单模板.txt', { type: 'text/plain' }),
}) })
```

`files` 是本次提交的 `ReadonlyMap<string, File>`。每个字段最多选择一个文件。框架检查必填、大小、文件名、声明类型和表单范围，应用负责检查实际内容与业务权限。不要把文件写入页面状态或日志。返回 `download` 时不提交页面变化，适用于普通点击和带表单参数的只读导出。文件示例见 [examples/files/app.ts](https://github.com/jenson-zhang-Linghao/mdui/blob/main/examples/files/app.ts)。

## 旧项目迁移

- npm 版 0.8.1 及更早版本使用 `AI_GUI_VIEW_KEY`。当前源码优先读取 `MDUI_VIEW_KEY`，未设置时兼容旧变量。升级时沿用原密钥值。滚动升级期间可将两个变量设为相同的值。
- 浏览器会自动将当前标签页的页面上下文迁移至 `mdui.view.v1`。
- Vite 插件使用 `mdui()`。旧导出 `aiGui` 已标记为弃用，现有配置仍可运行。

### 从 0.7 升级到 0.8

MDUI 0.8.1 依赖 `@linghao-ai/markdown-browser@0.4.0`，支持通过 [`headers` 和 `fetch`](https://github.com/jenson-zhang-Linghao/mdui/blob/main/packages/markdown-browser/README.md#自定义请求头和-fetch) 按实例传入业务凭证。独立运行解释器的应用也请升级到该版本。普通表单沿用原有的 JSON 提交方式。

- 解释器新增本地表单草稿，可用 `fill`、`select`、`clear` 和 `reset` 编辑，再用 `submit` 一次提交。
- [文件扩展](#文件上传与下载)在显式表单中支持 `file` 字段，沿用 MDL 与 MDSP v0.2 的 `click` 和 `submit`。下载时页面和版本保持不变。
- 使用 React 入口的 `post` 时，若操作可能触发下载，先检查结果中的 `download`，再读取 `html` 或 `markdown`。

### 从 0.6 升级到 0.7

HTML 和 MDL 可以分别编写服务端模板，共用同一份业务数据和事件处理函数。原有的通用模板和 `*.ai.mdx` 文件仍可使用。

- 在 `createHuman` 中按路径注册菜单、列表、编辑页、弹窗或组件树的 HTML 模板。
- 用 `List` 提供具名行数据，在 `*.mdl.mdx` 中使用 `Text`、`Field`、`Action`、`Form` 和 `Rows` 编写页面。
- 在 [订单示例](https://github.com/jenson-zhang-Linghao/mdui/tree/main/examples/commerce/pages) 中对照 `orders.html.tsx`、`orders.mdl.mdx` 和 `orders.page.ts`。更多用法见[模板指南](https://github.com/jenson-zhang-Linghao/mdui/blob/main/docs/mdx.md)。

MDL 和 MDSP 协议版本保持 v0.2，解释器继续使用 `@linghao-ai/markdown-browser@0.2.1`。

### 从 0.5 升级到 0.6

框架包更名为 `@linghao-ai/mdui`。安装新包后，将旧的 `@linghao-ai/ai-gui` 导入及其子路径统一替换为新包名，重新编译 MDX 模板。HTTP 路径保持不变。

页面协议 MDL 和服务端协议 MDSP 的 v0.2 草案增加了表单范围校验。使用 `@linghao-ai/markdown-browser` 的客户端可以继续调用 `submit(编号, fields)`。

### 从 0.4 升级到 0.5

- 将 HTML 和 MDX 渲染移到服务端。客户端可使用 `ServerView` 展示后端生成的 HTML。
- AI 客户端使用 `@linghao-ai/markdown-browser` 解析当前页的数字引用。向 `/ai/action` 提交业务动作与固定参数，表单字段按业务名一次发送。旧的数字点击指令不能直接提交给该 HTTP 接口。
- 多实例部署需为业务服务配置一致的页面上下文密钥和应用版本。Agent 独立运行，无需此密钥。

参阅 [MDL 页面标记](https://github.com/jenson-zhang-Linghao/mdui/blob/main/docs/protocol/mdl.md) 和 [MDSP 服务端渲染](https://github.com/jenson-zhang-Linghao/mdui/blob/main/docs/protocol/mdsp.md)。
