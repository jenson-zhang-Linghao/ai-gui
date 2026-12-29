# AI-GUI 的 MDX 开发规范

MDX 是服务端模板。模板输出的字段与操作遵循 [AIML](protocol/aiml.md)，后端按 [AISP](protocol/aisp.md) 处理提交。独立解释器只读取渲染结果，无需加载模板或 React。

## 先改一个页面

运行 `npm ci`、`npm run dev`。打开[订单查询](http://127.0.0.1:5173/orders)，在 [orders.ai.mdx](../examples/commerce/pages/orders.ai.mdx) 里把 `<Filters />` 改成 `<Filters title="订单筛选与操作" />`。保存后重新打开该页，查看「AI 视图」的标题变化。可切换到「原始 MD」检查当前订单页的完整引用。未附带上下文的 `GET /ai/page` 读取初始页。开发服务重启后，使用临时密钥的旧上下文会失效。

下例是一份完整的订单查询模板。标题、说明、区块次序都可以在模板中编辑。

```mdx
# {props.title}

<Location />

<Filters title="订单筛选与操作" />

<Summary note="有效订单含待付款，不含已取消。已收款计待发货、已发货、已完成" />

<Table />

<Pagination />

<Dialog />

<Navigation />

<BatchHint />
```

## 文件职责

| 文件 | 内容 |
| --- | --- |
| [examples/commerce/pages](../examples/commerce/pages) 下的 `*.page.ts` | 状态、控件、数据、权限范围内的可用动作及事件处理 |
| 同目录的 `*.ai.mdx` | 选择 AI 可以读取的内容、分组、说明和排列顺序 |
| [packages/ai-gui/src/mdx/components.ts](../packages/ai-gui/src/mdx/components.ts) | 将控件和数据变为 Markdown，复用同一套编号、转义和增量处理 |
| [packages/ai-gui/src/renderers/markdown.ts](../packages/ai-gui/src/renderers/markdown.ts) | 路由到模板的映射、传入参数、检查标题、字段名和操作链接 |
| [packages/ai-gui/src/mdx/jsx-runtime.ts](../packages/ai-gui/src/mdx/jsx-runtime.ts) | 把编译后的 JSX 求值为字符串，支持标题、段落、列表、强调、引用、代码和链接 |
| [packages/ai-gui/src/renderers/html.tsx](../packages/ai-gui/src/renderers/html.tsx) | 用 React 渲染人类页面，与 MDX 共享同一份页面数据和控件 |

`npm run mdx` 使用 `@linghao-ai/ai-gui/mdx` 的 `compileTemplate` 把 `examples/<应用>/pages/*.ai.mdx` 编译到 `examples/<应用>/generated/`，生成文件引用 `@linghao-ai/ai-gui/mdx/jsx-runtime`。通用模板由框架构建并随包分发。开发、测试、构建、预览和模型复测会自动编译。按页面状态动态生成 Markdown 字符串，无需保存每次操作的 .md 文件。

在其他项目中，`@linghao-ai/ai-gui/vite` 的 `aiGui()` 插件可直接编译 Vite 模块图内的 `*.ai.mdx`，`?raw` 可读取源码。TypeScript 项目可在 `compilerOptions.types` 加上 `@linghao-ai/ai-gui/mdx/types`。示例的路由还会由 Node 测试和 Vite 配置直接加载，因此提前生成 ESM 文件。

## 模板约定

- 首行为 `# {props.title}`，下一块为 `<Location />`。结果前两行标明页面、路径和版本，决定能否复用增量基线。各组件按独立块书写，块间空一行。
- 可用参数有 `props.page`、`props.title`、`props.version`。表达式可以读页面状态。业务动作由 TS 处理，模板保持纯函数，避免读取时间、随机数、DOM、环境变量及密钥。只编译可信开发者的模板。
- 每个可见字段和操作只出现一次。字段使用 `[name:text]`、`[role:select]` 等标记，禁止修改的字段带 `:locked`。操作使用 `[取消](click:4)` 或 `[保存](submit:3)`，框架自动附加状态和原因。编号来自当前页面，切页和筛选后可能变化。禁止手写操作编号。对外部输入使用内置组件或 `escapeData` 转义，避免文本中的方括号被误当成操作。
- `<Tree />` 将页面组件树里的 `Form({ name, children })` 渲染为 `:::form 名称` 到 `:::`。带提交字段的 `<Dialog />` 与工具栏也会生成边界。不要在 MDX 中手写或移动边界，服务端会核对字段和链接的表单归属。
- 弹窗打开后仅显示顶层操作。组件在不适用的状态自动隐藏。表单可使用 `<Dialog />`，也可以按 [新增订单](../examples/commerce/pages/orders-new.ai.mdx) 的方式拆成描述、字段、明细和动作。两种写法同一状态只用一套。
- 在应用自己的 `defineRoutes` 中声明路径、标题、描述和可选模板，再把页面处理函数注册到 `defineApp` 的 `pages`。参考[任务路由](../examples/tasks/routes.ts)和[任务应用](../examples/tasks/app.ts)。未指定模板时使用[通用模板](../packages/ai-gui/src/mdx/default.ai.mdx)。订单示例的源码查看器使用路径去掉首个斜杠、其余斜杠换成短横线的文件名。
- 语义字段保留原始值，补充说明由 `defineRoutes` 的 `aiFields` 配置格式化，未配置时使用内置格式。业务名、类型、标签与日期范围等约束由框架附加，模板无需知道 React 使用何种输入控件。参考[语义字段接入指南](framework.md#语义字段与渲染解耦)。
- 应用自定义组件通过 `defineComponent` 注册，`renderAI` 返回纯文本。框架转义后自动生成字段或链接。带导航的树页面模板需同时包含 `<Tree />` 和 `<Navigation />`。
- 新增共享 MDX 区块时，在 `createMarkdownComponents` 中定义并加入返回的 `components`。组件接收 MDX 属性，输出字符串。不支持的标签、缺失组件、重复或遗漏字段及操作会抛出错误。

| 组件 | 作用 |
| --- | --- |
| Tree | 递归输出分区、行、文本、徽标、内置控件和已注册组件，参考[任务安排模板](../examples/tasks/pages/plan.ai.mdx) |
| Location、Menu | 路径、版本、弹窗层次和顶层功能目录 |
| Filters、Summary | 工具栏和汇总，可用 `title`、`note` 设置文案 |
| Table、Pagination | 列名、可操作行和分页，未变化行可压缩 |
| Description、Fields、Items、Actions | 表单说明、输入项、商品等明细、提交与取消 |
| Dialog | 上述四个表单区块的组合 |
| Navigation、BatchHint | 允许的导航及跨页批次提示 |

## 服务端渲染

服务端根据当前版本生成 HTML 和 Markdown。浏览器只显示结果、提交操作。订单实验台的 `view=iframe` 和 `view=single` 选项只改变 HTML 所在的容器。独立业务页 `/ai/view` 支持原生表单提交。

MDX 组件先生成带编号的正文，例如 `[保存](submit:3)`。服务端输出 AIML 时将它写成 `[保存][3]`，并在文末追加定义，例如 `[3]: action:user.save?id=101 "submit"`。模板作者无需手写查询串或维护编号表。

Pi Agent 通过 MarkdownBrowser 调用 `/ai/page` 和 `/ai/action`，可在没有浏览器连接时运行。实验台「原始 MD」展示带引用定义的服务端原文，「AI 视图」展示解释后的完整正文，控制台的「调用明细」展示实际提供给模型的全量、增量或回执。确认页强制使用全量。

## 验证

运行 `npm test` 做离线测试，运行 `npm run build` 做类型检查和生产构建。运行 `npm run verify:ai` 在独立内存会话中复测七个服务端场景，会消耗已配置的 DeepSeek 额度。
