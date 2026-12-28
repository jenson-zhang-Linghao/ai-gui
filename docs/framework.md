# AI-GUI 框架接入指南

一个应用由路由清单、业务状态和页面处理函数组成。框架把页面描述交给 React 与 Markdown 两个渲染器，点击和填值由同一组服务端事件处理。浏览器只接收可序列化的视图。

## 选择示例

| 入口 | 适合参考的内容 |
| --- | --- |
| [待办清单](../examples/tasks/app.ts) | 跨页共享状态、语义字段、客户端 MDX 渲染、可选 Pi Agent |
| [订单实验台](../examples/commerce/app.ts) | 跨页传参、返回时恢复筛选、分层弹窗、同名检查、接入 Agent |
| [独立灯光示例测试](../tests/framework.test.ts) | 只在 Node 中使用框架，测试异步事件与导航 |

首次启动先运行 `npm ci`。使用 `npm run dev` 打开默认订单实验台，使用 `npm run dev:tasks` 打开待办清单。两个服务默认分别监听 5173 和 5174。待办示例使用浏览器生成 Markdown，同时也保留服务端的 `/ai/page` 接口。[待办 Agent 控制台](http://127.0.0.1:5174/tasks?view=agent)可单独打开。

## 模块边界

| 入口 | 用途 |
| --- | --- |
| [ai-gui](../packages/ai-gui/src/index.ts) | 注册路由、声明页面、组合应用、执行批次和计算增量 |
| [ai-gui/server](../packages/ai-gui/src/server.ts) | 建立独立内存会话，挂载 Connect 中间件，处理 HTTP、SSE、版本和统计 |
| [ai-gui/react](../packages/ai-gui/src/browser.ts) | React 视图、SSE 订阅、串行派发操作 |
| [ai-gui/devtools](../packages/ai-gui/src/Panels.tsx) | AI 视图、控制台与统计面板 |
| [ai-gui/mdx](../packages/ai-gui/src/mdx/index.ts) | 编译自定义模板、转义页面数据 |
| [ai-gui/vite](../packages/ai-gui/src/vite.ts) | 开发与预览服务挂载、模板转换 |
| [ai-gui/style.css](../packages/ai-gui/src/style.css) | 可选的全局样式 |
| [adapters](../examples/shared/adapters/pi-agent.ts) | 可选的 Pi 与 DeepSeek 适配器，只在服务端载入 |

## 从零声明一个应用

本仓库先运行 `npm run build:framework`。其他项目可以安装 [ai-gui 的本地压缩包](../packages/ai-gui/README.md)。以下示例保存为 `lamp.mjs` 即可通过 `node lamp.mjs` 运行。

```js
import { defineApp, definePage, defineRoutes, executeBatch } from 'ai-gui'
import { createSession } from 'ai-gui/server'

const manifest = defineRoutes({
  '/': { title: '设备中心' },
  '/lamp': { title: '台灯', description: '查看并切换台灯状态' },
})

const lamp = definePage({
  path: '/lamp', title: '台灯', initialState: () => false,
  onOpen: state => ({ state, message: '已打开' }),
  onBack: state => ({ state, message: '已返回' }),
  render: (state, { Table, Button }) => Table({
    title: '灯光', toolbar: [], data: [{ id: 1 }], page: 1, pageSize: 1,
    columns: [{ label: '当前状态', cell: () => state ? '亮' : '暗' }],
    actions: () => [Button('切换', () => ({ state: !state, message: '已切换' }))],
    onPage: () => ({ state, message: '已翻页' }),
  }),
})

const app = defineApp({
  manifest, initialState: lamp.initialState,
  pages: { '/lamp': lamp.describe },
})
const session = createSession(app)
const result = await executeBatch(session, session.snapshot.version, ['台灯', '切换'], '示例')
console.log(result.message, session.snapshot.markdown)
```

- `defineRoutes` 按声明顺序从首页 `/` 生成菜单，路由标题须唯一。可在条目上指定 `aliases` 和 `template`。路由清单由服务端和浏览器共享，避免引入密钥或服务端依赖。
- `definePage` 在渲染过程中按可见顺序分配操作编号。独立页面可以使用 `onOpen` 和 `onBack`。接入 `defineApp` 后，应用路由处理打开和历史返回，页面负责弹窗及表单内部返回。
- `defineApp` 在每个会话中调用 `initialState`。页面可以直接处理整个应用状态，也可用 `mapPage` 把局部状态合并回应用。事件返回新状态和消息。要跳转时附加 `navigate: { path, params }`，要回到上一个页面时附加 `back: true`。
- `capture` 保存筛选、页码等导航信息。`enter` 接收当前业务状态、目的地和可选的历史信息。返回时把历史筛选应用到最新业务数据。未编辑的临时页面可通过 `transient` 允许导航。`decorate` 可设置当前页的业务提示与控件限制。
- `Button` 的第三个参数可声明 `{ batchBoundary: true }`，用于保存或发布等需要独立完成的动作。核对页自动停批。行操作可通过 `#行ID/按钮名` 定位，`requiresRowId` 要求批量指令提供显式行 ID。单个控件编号只在对应版本有效。

## 语义字段与渲染解耦

0.3 的 `Field` 和 `Action` 把业务声明与渲染配置分开。参考[完整可运行示例和字段类型表](../packages/ai-gui/README.md#语义字段与动作)。

```ts
Field({
  name: 'deliveryDate', label: '配送日期', type: 'date',
  required: true, min: '2028-02-01', max: '2028-03-31',
  value: state.deliveryDate,
  onChange: deliveryDate => ({ state: { ...state, deliveryDate }, message: '已安排' }),
})
```

- 业务页仅使用 `render` 提供的构造函数。字段的名称、类型和约束会进入页面快照，业务回调、校验函数与 React 控件留在各自模块中。
- [任务安排](../examples/tasks/app.ts)按任务 ID 建立行作用域。[React 入口](../examples/tasks/main.tsx)单独绑定[日期输入和清空按钮](../examples/tasks/date-picker.tsx)。两种交互共享同一个编号。额外的界面操作不占用 AI 编号。
- [路由清单](../examples/tasks/routes.ts)只定制 AI 的空值文本。AI 直接提交目标日期，不需要定位月份和日期格。客户端与服务端使用同一份路由生成 Markdown。
- `Field` 支持组件树、弹窗字段和表格工具栏。字段通过 `fill` 赋值，业务动作通过 `click` 触发。旧版组件可与新声明混用。若自定义代码原先根据 `type === 'button'` 区分指令，请改用 `controlAction(control)`。
- 必填字段允许初始值为空，禁止写入空值。独立的提交动作仍需检查业务完整性。参考[回归测试](../tests/fields.test.ts)。

## 控件状态

从 0.4 起，应用在每次渲染时根据业务数据计算控件状态。可以将已有校验提取为返回原因或 `undefined` 的纯函数，供按钮提示和最终提交共用。参见[订单校验](../examples/commerce/pages/order-data.ts)、[订单页面](../examples/commerce/pages/orders.page.ts)和[待办事项](../examples/tasks/app.ts)。

```ts
Button('核对订单', review, { disabled: draftIssue(draft, state) })
Action({ name: 'save', label: '保存', onExecute: save,
  disabled: !state.name.trim() && '请填写姓名', busy: state.saving && '正在保存' })
Field({ name: 'code', label: '编号', type: 'text', value: state.code,
  readOnly: state.locked && '已归档', onChange: changeCode })
Select('配送', state.method, ['自提', '加急'], changeMethod, {
  disabledOptions: state.remote ? { 加急: '超出配送范围' } : undefined,
})
```

- `visibleControls(page)` 返回所有可见控件，包括暂时不可用的编号。`availableControls(page)` 只返回当前可以操作的控件。自定义客户端可使用 `controlState(c)`、`controlHint(c)` 和 `optionReason(c, value)`。
- 同批操作按每一步的新快照检查状态。可先填写任务内容再点击“添加”。先清空再点击时，批次保留清空结果并在点击处停止。状态变化不改变动作身份，切页、换行和过期版本仍受原有规则约束。
- 按钮置灰适用于可公开的功能。对用户不应看到的操作，不注册该控件。权限校验、业务校验与异步请求去重仍由应用负责。状态原因会写入页面和 AI 上下文，请勿包含敏感信息。
- 详见[包 API](../packages/ai-gui/README.md#控件状态)和[状态回归测试](../tests/availability.test.ts)。

## 组件树与自定义组件

从 0.2 起，`definePage` 可返回 `Page({ title, children })`。分区和行可以嵌套，叶子可以是文本、徽标、内置控件或注册的组件。参考[独立运行示例](../packages/ai-gui/README.md#组件树与自定义组件)。

```tsx
import { defineComponent } from 'ai-gui'

const Priority = defineComponent({
  name: 'Priority', actions: ['fill'],
  validate: value => ['普通', '紧急'].includes(value),
  renderAI: ({ label, value }) => label + ' = ' + value + ' (普通/紧急)',
  renderHuman: ({ label, value, fill }) => (
    <label>{label}
      <select value={value} onChange={e => fill(e.currentTarget.value)}>
        <option>普通</option><option>紧急</option>
      </select>
    </label>
  ),
})
```

1. 在共享路由中使用 `defineRoutes(entries, { components: [Priority] })`，在 React 端使用 `createHuman({ components: manifest.components })`。也可只在 `defineApp` 注册并使用返回的 `app.manifest`。同一应用内名称必须唯一。
2. 在 `render(state, { Page, Section, Row, Custom })` 中构造 `Custom('Priority', { label: '优先级', value: state.priority }, priority => ({ state: { ...state, priority }, message: '已更新' }))`，作为行或分区的子节点。包装页面函数时把第二个参数传给 `describe`。
3. 每个自定义节点可只读、点击或填值。框架处理编号、版本、动作类型和输入长度，随后执行组件校验，再调用业务函数。渲染器与业务函数留在各自进程，浏览器快照只携带视图数据。自定义属性放在 `data`，不要传入密钥。
4. 编号按树的显示顺序分配，重复、隐藏、跨页面复用的控件以及循环引用会报错。为重复行提供稳定的 `rowId`，为动态分区提供 `id`，避免同名操作混淆。框架还会检查组件名称和祖先路径。
5. 原有 `Table`、`Dialog` 仍作为独立页面使用。对页面类型做穷举时增加 `tree` 分支，弹窗可用 `isDialog(page)` 判断。若从 0.1 升级时 Vite 仍缓存旧导出，重启开发进程。

## 动作身份

- 控件编号随页面重新分配。服务端检查写入版本。批次复用编号、浏览器在连续编辑后发送排队动作时，还会检查页面、弹窗目标、行、角色、类型、标签和控件 ID。控件移位或身份不唯一时停止执行，重新读取后再操作。
- `#3/完成` 只能操作真实 ID 为 3 的行。标题或别名为 `#3` 的其他行不能匹配。明细行请设置 `rowId`，编辑对象请设置 `target`。
- `Button`、`Input`、`Select` 和 `Quantity` 的末尾选项支持 `id`。若相同位置、相同标签的控件切换到另一业务动作，请主动切换 ID，例如 `Button('提交', save, { id: 'save-draft' })`。不同回调若产生完全相同的视图，框架无法单独推断其语义差异。参考[回归测试](../tests/identity.test.ts)。

## 接入浏览器和服务

1. 在 `examples/<应用>/` 放置路由、应用、浏览器入口和服务端入口。参考[待办入口](../examples/tasks/main.tsx)及[中间件](../examples/tasks/server.ts)。
2. 服务端调用 `createMiddleware(app)`。浏览器调用 `useGuiSession(manifest, 'client', onError)` 获取快照、连接状态及 `dispatch`，或选择 `server` 模式。可通过 `createHuman` 注入图标和文案，服务端与前端共用相同的视图配置。
3. 可选模板放在应用的 `pages/*.ai.mdx`，编译后从 `examples/<应用>/generated/` 引入。省略模板时使用框架默认模板。约定见 [MDX 开发规范](mdx.md)。
4. 在[浏览器入口](../examples/main.tsx)和 [Vite 配置](../vite.config.ts)分别选择同一个应用的前后端入口。为新应用指定单独的构建目录。业务模块无需注册到框架源码中。
5. 需要模型时通过 `createMiddleware(app, { agent })` 注入适配器，参考[待办服务](../examples/tasks/server.ts)和[订单服务](../examples/commerce/server.ts)。未接入时，普通页面与指令照常工作，`POST /ai/task` 返回 503。

## 验证和限制

运行 `npm test` 验证框架与示例。分别运行 `npm run build` 和 `npm run build:tasks` 构建到 `dist/`、`dist-tasks/`。配套预览命令为 `npm run preview` 和 `npm run preview:tasks`。独立托管静态产物缺少中间件。

每次调用 `createSession` 会创建新会话。每个中间件实例默认共享一个会话，同一服务的多个浏览器窗口会同步操作。数据驻留在内存中，重启后恢复初始数据。框架包包含 ESM、声明文件和可选样式。用 `npm run pack:framework` 打包，`npm run test:package` 验证独立安装。核心和会话无需安装 React、Pi 或模型 SDK。订单示例通过 `metrics` 注入 HTML 与 Markdown 的 token 统计。
