# MDUI 的 MDX 开发规范

MDX 是服务端模板。模板输出的字段与操作遵循 [MDL](protocol/mdl.md)，后端按 [MDSP](protocol/mdsp.md) 处理提交。独立解释器只读取渲染结果，无需加载模板或 React。

## 对照订单列表的两份模板

运行 `npm ci`、`npm run dev`，打开[订单查询](http://127.0.0.1:5173/orders?view=single)。点「HTML 源码」或「MDL 源码」，可在两份模板和共享后端之间切换。「原始 MD」展示实际返回的 MDL 文档及引用定义。

- [orders.page.ts](../examples/commerce/pages/orders.page.ts) 用 `List` 筛出当前页的数据，为每笔订单提供商品、件数、客户、金额、状态和可用操作。每个事件只注册一次。字段标签供通用渲染和批量操作回执使用。
- [orders.html.tsx](../examples/commerce/pages/orders.html.tsx) 用 React 在服务端生成表格。商品与单号放在同一格，客户与金额放在同一格。用 `field(query)` 渲染输入框，用 `{...button(action)}` 将已有事件绑定到按钮。模板在 [theme.ts](../examples/commerce/theme.ts) 的 `lists` 中注册。
- [orders.mdl.mdx](../examples/commerce/pages/orders.mdl.mdx) 逐行列出单号、商品、客户、应付、状态和操作，定义自己的空状态、统计说明和分页文案。在 [menu.page.ts](../examples/commerce/pages/menu.page.ts) 给 `/orders` 指定编译后的模板。弹窗打开时只渲染当前弹窗的内容。

例如，把 MDL 模板的「筛选与操作」改成「订单筛选」，保存并重新打开页面。HTML 的表格和按钮会保持原样。修改共享后端的状态转换条件，两端的可用操作会一起变化。

在订单模板中，`page.rows.map` 每次取一笔订单。下面的片段展示如何用同一个客户操作和一组订单操作编写完整行和增量行。

```mdx
const customer = <Action control={order.customer}/>
const actions = order.actions.map(action => <Action control={action}/>).join(' ')
return {
  text: <>#{order.id} <Text value={order.product}/>{quantity} {customer} <Text value={order.amount}/> <Text value={order.status}/> {actions}</>,
  short: <>#{order.id} {customer} {actions}</>,
}
```

`<Rows entries={...}/>` 在有增量基线且整行内容未变时可选用 `short`，保留本次操作编号。完整读取始终展示 `text`。输入字段用 `<Field control={query}/>`，业务文本用 `<Text value={...}/>` 转义。带表单的页面仍需保留表单边界。

## 其他示例

[商城](../examples/commerce/pages)和[任务中心](../examples/tasks/pages)的每个路由都配有 `*.html.tsx` 和 `*.mdl.mdx`。HTML 模板由 [商城主题](../examples/commerce/theme.ts) 或 [任务服务](../examples/tasks/server.ts) 注册，MDL 模板由相应的路由表注册。两端使用同一份后端控件，HTML 的按钮属性和 MDL 的操作引用都由框架生成。

| 页面 | HTML | MDL | 后端 |
| --- | --- | --- | --- |
| 用户管理 | [用户与确认框](../examples/commerce/pages/users.html.tsx) | [列表与表单](../examples/commerce/pages/users.mdl.mdx) | [用户操作](../examples/commerce/pages/users.page.ts) |
| 客户管理 | [客户资料](../examples/commerce/pages/customers.html.tsx) | [客户行与保存](../examples/commerce/pages/customers.mdl.mdx) | [客户资料和汇总](../examples/commerce/pages/customers.page.ts) |
| 经营统计 | [分组表格](../examples/commerce/pages/stats.html.tsx) | [分组明细](../examples/commerce/pages/stats.mdl.mdx) | [金额计算](../examples/commerce/pages/stats.page.ts) |
| 新增订单、编辑与详情 | [订单弹窗](../examples/commerce/pages/orders-new.html.tsx) | [订单与选择器](../examples/commerce/pages/orders-new.mdl.mdx) | [订单流程](../examples/commerce/pages/orders.page.ts) |
| 待办、已完成 | [添加与完成](../examples/tasks/pages/tasks.html.tsx) · [恢复](../examples/tasks/pages/done.html.tsx) | [待办](../examples/tasks/pages/tasks.mdl.mdx) · [已完成](../examples/tasks/pages/done.mdl.mdx) | [任务状态](../examples/tasks/app.ts) |
| 任务安排 | [日期输入](../examples/tasks/pages/plan.html.tsx) | [按任务编号填日期](../examples/tasks/pages/plan.mdl.mdx) | [任务安排](../examples/tasks/app.ts) |

## 文件职责

| 文件 | 内容 |
| --- | --- |
| [examples/commerce/pages](../examples/commerce/pages) 下的 `*.page.ts` | 状态、控件、数据、权限范围内的可用动作及事件处理 |
| 同目录的 `*.html.tsx` | 独立编写 HTML 页面布局，绑定后端提供的字段与操作 |
| 同目录的 `*.mdl.mdx` 或 `*.ai.mdx` | 选择 AI 可以读取的内容、分组、说明和排列顺序 |
| [packages/mdui/src/mdx/components.ts](../packages/mdui/src/mdx/components.ts) | 将控件和数据变为 Markdown，复用同一套编号、转义和增量处理 |
| [packages/mdui/src/renderers/markdown.ts](../packages/mdui/src/renderers/markdown.ts) | 路由到模板的映射、传入参数、检查标题、字段名和操作链接 |
| [packages/mdui/src/mdx/jsx-runtime.ts](../packages/mdui/src/mdx/jsx-runtime.ts) | 把编译后的 JSX 求值为字符串，支持标题、段落、列表、强调、引用、代码和链接 |
| [packages/mdui/src/renderers/html.tsx](../packages/mdui/src/renderers/html.tsx) | 用 React 渲染人类页面，与 MDX 共享同一份页面数据和控件 |

`npm run mdx` 使用 `@linghao-ai/mdui/mdx` 的 `compileTemplate` 把 `examples/<应用>/pages/` 下的 `*.mdl.mdx` 和 `*.ai.mdx` 编译到 `examples/<应用>/generated/`，生成文件引用 `@linghao-ai/mdui/mdx/jsx-runtime`。通用模板由框架构建并随包分发。开发、测试、构建、预览和模型复测会自动编译。按页面状态动态生成 Markdown 字符串，无需保存每次操作的 .md 文件。

在其他项目中，`@linghao-ai/mdui/vite` 的 `mdui()` 插件可直接编译 Vite 模块图内的 `*.mdl.mdx` 和 `*.ai.mdx`，`?raw` 可读取源码。TypeScript 项目可在 `compilerOptions.types` 加上 `@linghao-ai/mdui/mdx/types`。示例的路由还会由 Node 测试和 Vite 配置直接加载，因此提前生成 ESM 文件。

## 模板约定

- 首行为 `# {props.title}`，下一块为 `<Location />`。结果前两行标明页面、路径和版本，决定能否复用增量基线。各组件按独立块书写，块间空一行。
- 可用参数有 `props.page`、`props.title`、`props.version` 和 `props.components`。表达式可以读页面状态。业务动作由 TS 处理，模板保持纯函数，避免读取时间、随机数、DOM、环境变量及密钥。只编译可信开发者的模板。
- 每个可见字段和操作只出现一次。字段使用 `[name:text]`、`[role:select]` 等标记，禁止修改的字段带 `:locked`。操作使用 `[取消](click:4)` 或 `[保存](submit:3)`，框架自动附加状态和原因。编号来自当前页面，切页和筛选后可能变化。禁止手写操作编号。对外部输入使用内置组件或 `escapeData` 转义，避免文本中的方括号被误当成操作。
- `<Tree />` 将页面组件树里的 `Form({ name, children })` 渲染为 `:::form 名称` 到 `:::`。带提交字段的 `<Dialog />` 与工具栏也会生成边界。不要在 MDX 中手写或移动边界，服务端会核对字段和链接的表单归属。
- 弹窗打开后仅显示顶层操作。组件在不适用的状态自动隐藏。表单可使用 `<Dialog />`，也可以用 `<Form name={page.submit.form}>` 包含字段和操作，按 [新增订单](../examples/commerce/pages/orders-new.mdl.mdx) 的方式拆成描述、字段、明细和动作。两种写法同一状态只用一套。
- 在应用自己的 `defineRoutes` 中声明路径、标题、描述和可选模板，再把页面处理函数注册到 `defineApp` 的 `pages`。参考[任务路由](../examples/tasks/routes.ts)和[任务应用](../examples/tasks/app.ts)。未指定模板时使用[通用模板](../packages/mdui/src/mdx/default.ai.mdx)。
- 语义字段保留原始值，补充说明由 `defineRoutes` 的 `aiFields` 配置格式化，未配置时使用内置格式。业务名、类型、标签与日期范围等约束由框架附加，模板无需知道 React 使用何种输入控件。参考[语义字段接入指南](framework.md#语义字段与渲染解耦)。
- 应用自定义组件通过 `defineComponent` 注册，`renderAI` 返回纯文本。框架转义后自动生成字段或链接。带导航的树页面模板需同时包含 `<Tree />` 和 `<Navigation />`。
- 新增共享 MDX 区块时，在 `createMarkdownComponents` 中定义并加入返回的 `components`。组件接收 MDX 属性，输出字符串。不支持的标签、缺失组件、重复或遗漏字段及操作会抛出错误。

| 组件 | 作用 |
| --- | --- |
| Text、Field、Action | 转义业务文本，输出业务字段或操作。可在[任务安排](../examples/tasks/pages/plan.mdl.mdx)中查看按行绑定日期的例子 |
| Rows | 接收包含 `text` 和可选 `short` 的行数组，按基线压缩未变行 |
| Form | 使用后端分配的表单名称生成 MDL 边界，字段与提交操作必须属于该表单 |
| Tree | 在通用模板中递归输出分区、行、文本、徽标、内置控件和已注册组件 |
| Location、Menu | 路径、版本、弹窗层次和顶层功能目录 |
| Filters、Summary | 工具栏和汇总，可用 `title`、`note` 设置文案 |
| Table、Pagination | 列名、可操作行和分页，未变化行可压缩 |
| Description、Fields、Items、Actions | 表单说明、输入项、商品等明细、提交与取消 |
| Dialog | 上述四个表单区块的组合 |
| Navigation、BatchHint | 允许的导航及跨页批次提示 |

## 服务端渲染

服务端根据当前版本生成 HTML 和 Markdown。浏览器只显示结果、提交操作。订单实验台的 `view=iframe` 和 `view=single` 选项只改变 HTML 所在的容器。独立业务页 `/mdui/view` 支持原生表单提交。

MDX 组件先生成带编号的正文，例如 `[保存](submit:3)`。服务端输出 MDL 时将它写成 `[保存][3]`，并在文末追加定义，例如 `[3]: action:user.save?id=101 "submit"`。模板作者无需手写查询串或维护编号表。

Pi Agent 通过 MarkdownBrowser 调用 `/mdui/page` 和 `/mdui/action`，可在没有浏览器连接时运行。实验台「原始 MD」展示带引用定义的服务端原文，「AI 视图」展示解释后的完整正文，控制台的「调用明细」展示实际提供给模型的全量、增量或回执。确认页强制使用全量。

## 验证

运行 `npm test` 做离线测试，运行 `npm run build` 做类型检查和生产构建。运行 `npm run verify:ai` 在独立内存会话中复测七个服务端场景，会消耗已配置的 DeepSeek 额度。
