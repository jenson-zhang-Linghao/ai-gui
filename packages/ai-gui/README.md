# ai-gui

一份页面声明同时提供 React 界面和可操作的 Markdown。会话在服务端保存状态、运行事件处理函数，浏览器和模型通过带版本的动作访问同一页面。

## 安装与运行

将压缩包复制到新项目，运行 `npm install ./ai-gui-0.4.0.tgz`。包使用 ESM，内含 TypeScript 声明。核心和 Node 会话没有第三方运行时依赖。将以下代码保存为 `lamp.mjs`，运行 `node lamp.mjs`。

```js
import { defineRoutes, definePage, defineApp, executeBatch } from 'ai-gui'
import { createSession } from 'ai-gui/server'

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

## 按需接入

| 入口 | 用途 | 额外依赖 |
| --- | --- | --- |
| `ai-gui` | 页面、路由、应用、批处理和 Markdown 增量 | 无 |
| `ai-gui/server` | `createSession`、`createMiddleware`、SSE | Node.js，TS 项目使用 `@types/node` |
| `ai-gui/react` | `Human`、`FrameView`、`useGuiSession` | React 19.2、lucide-react 1.91 |
| `ai-gui/devtools` | `AgentView`、`Console`、`Metrics` | 同 React 入口 |
| `ai-gui/style.css` | 可选的全局页面和组件样式 | 支持 CSS 的打包工具 |
| `ai-gui/mdx` | `compileTemplate`、`escapeData` | 编译自定义模板需 @mdx-js/mdx 3.1 |
| `ai-gui/vite` | `aiGui` 挂载开发和预览中间件，编译 .ai.mdx | Vite 7.3，编译模板需 MDX |

浏览器项目可安装 `react@^19.2 react-dom@^19.2 lucide-react@^1.91`，在入口引入 `import 'ai-gui/style.css'`。在 Vite 配置中从 `ai-gui/vite` 导入 `aiGui`，配置 `plugins: [aiGui({ middleware: () => createMiddleware(app) })]`。中间件仅允许本机同源 HTTP 访问。每个实例有一个共享内存会话，重启会重置状态。可按需注入 `agent` 或 `metrics`，默认关闭模型与 token 统计。

默认模板已编译。Vite 中可直接导入可信的 `*.ai.mdx`，在 tsconfig 的 `types` 列表中加入 `ai-gui/mdx/types`。Node 直接运行的路由和 Vite 配置需预先用 `compileTemplate(source, path)` 生成 ESM 文件，生成代码会引用 `ai-gui/mdx/jsx-runtime`。

## 动作身份

- `[3]` 表示当前页面上的第 3 个控件。单次写操作必须携带读取时的版本。遇到版本冲突或编号失效时重新读取快照。
- `#7/切换` 按真实行 ID 定位。表格使用数据的 `id`，弹窗明细使用 `rowId`。名称和别名里的数字不能代替 ID。
- 动态控件若会复用名称、类型和位置，应在最后一个选项参数中指定稳定的业务 ID，例如 `Button('保存', save, { id: 'save-draft' })`。编辑不同对象时设置弹窗的 `target`。框架无法从相同的视图数据推断回调语义已变化。
- 批次会在确认步骤或声明了 `batchBoundary` 的动作处停止。失败前已成功的动作保留在 `receipts` 中。

## 组件树与自定义组件

在 `definePage` 的 `render` 中，使用 `Page`、`Section`、`Row`、`Text`、`Badge` 组合视图，按需加入 `Input`、`Select`、`Quantity`、`Button` 或 `Custom`。以下示例可以单独保存为 `devices.mjs` 运行。

```js
import { defineApp, defineComponent, definePage, defineRoutes, executeBatch } from 'ai-gui'
import { createSession } from 'ai-gui/server'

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
- `renderHuman` 接收组件属性及 `click()`、`fill(value)`，返回 React 可渲染内容。使用 `createHuman({ components: manifest.components })` 绑定注册表。服务端专用的业务处理函数留在页面中。
- `renderAI` 返回非空单行文本，框架统一转义并添加编号。自定义 MDX 模板用 `<Tree />` 输出组件树，再用 `<Navigation />` 输出导航。
- `validate(value, props)` 在服务端处理动作之前执行，支持异步；返回 `false` 或抛错会终止当前动作。附加数据放入 `props.data`，只传可公开的 JSON。
- 也可通过 `defineApp({ components: [...] })` 追加组件，使用返回的 `app.manifest` 渲染。自行包装页面时转发注册表，例如 `(state, components) => page.describe(state, components)`。
- 0.2 新增 `page.kind === 'tree'`。原有列表与弹窗入口保持可用，处理联合类型的代码可用 `isDialog(page)` 判断弹窗。

## 语义字段与动作

从 0.3 起，页面可使用 `Field` 描述业务值及约束，使用 `Action` 声明业务操作。服务端页面无需导入 React 或注册日期控件。以下示例可在 Node 中直接运行。

```js
import { defineRoutes, definePage, defineApp, executeBatch } from 'ai-gui'
import { createSession } from 'ai-gui/server'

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

`required: true` 禁止清空。可选字段通过 `fill(编号, "")` 清空，日期、文本和枚举回调收到空字符串，数字和布尔回调收到 `null`。服务端先检查内置约束，再调用可选的 `validate(value)`，通过后才调用 `onChange`。校验支持异步，返回 `false` 或抛错都会拒绝写入。跨字段和提交时的业务校验由应用处理。

- 人类端可通过 `createHuman({ fields: { date: MyDateInput }, actions: { resetDate: MyReset } })` 替换渲染器。字段渲染器接收 `field`、当前字符串 `value`、`setValue` 及可选的 `clear`，可以组合 `ai-gui/react` 的 `DefaultField`。组件树的动作渲染器按名称注册，通过 `execute()` 触发。
- AI 端由框架生成编号、标签、当前值和约束。使用 `defineRoutes(entries, { aiFields: { date: ({ value }) => value || '未安排' } })` 单独定制值文本。自定义输出会转义，不会增加动作编号。
- `name` 使用以英文字母或下划线开头的稳定标识，可包含数字、点和短横线，最长 80 个字符，保留字为 `back`。批次支持名称、可见标签和行限定符，如 `#7/deliveryDate`。同一作用域内请避免重名。
- 原有 `defineComponent`、`Custom`、`Button` 等继续可用。自定义执行器可以通过 `controlAction(control)` 判断该发出 `fill` 还是 `click`。

## 控件状态

从 0.4 起，控件可以保持可见并说明当前为何不能操作。上面的配送示例恢复默认日期后，AI 会看到 `[2]恢复默认日期（暂不可用 · 已是默认日期）`。React 和 AI 面板均禁用该按钮，服务端拒绝重复执行。改变日期后，下一份快照自动恢复按钮。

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
