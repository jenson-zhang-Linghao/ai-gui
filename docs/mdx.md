# AI-GUI 的 MDX 开发规范

## 先改一个页面

运行 `npm ci`、`npm run dev`。打开[订单查询](http://127.0.0.1:5173/orders?render=client)，在 [orders.ai.mdx](../examples/commerce/pages/orders.ai.mdx) 里把 `<Filters />` 改成 `<Filters title="订单筛选与操作" />`。保存后重新打开该页，查看「AI 视图」的标题变化。切换到服务端渲染，检查输出是否一致。开发时修改服务端模块会重启 Vite，重置内存里的模拟数据。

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
| [packages/ai-gui/src/renderers/markdown.ts](../packages/ai-gui/src/renderers/markdown.ts) | 路由到模板的映射、传入参数、检查标题和可见控件编号 |
| [packages/ai-gui/src/mdx/jsx-runtime.ts](../packages/ai-gui/src/mdx/jsx-runtime.ts) | 把编译后的 JSX 求值为字符串，支持标题、段落、列表、强调、引用、代码和链接 |
| [packages/ai-gui/src/renderers/html.tsx](../packages/ai-gui/src/renderers/html.tsx) | 用 React 渲染人类页面，与 MDX 共享同一份页面数据和控件 |

`npm run mdx` 使用 `ai-gui/mdx` 的 `compileTemplate` 把 `examples/<应用>/pages/*.ai.mdx` 编译到 `examples/<应用>/generated/`，生成文件引用 `ai-gui/mdx/jsx-runtime`。通用模板由框架构建并随包分发。开发、测试、构建、预览和模型复测会自动编译。按页面状态动态生成 Markdown 字符串，无需保存每次操作的 .md 文件。

在其他项目中，`ai-gui/vite` 的 `aiGui()` 插件可直接编译 Vite 模块图内的 `*.ai.mdx`，`?raw` 可读取源码。TypeScript 项目可在 `compilerOptions.types` 加上 `ai-gui/mdx/types`。示例的路由还会由 Node 测试和 Vite 配置直接加载，因此提前生成 ESM 文件。

## 模板约定

- 首行为 `# {props.title}`，下一块为 `<Location />`。结果前两行标明页面、路径和版本，决定能否复用增量基线。各组件按独立块书写，块间空一行。
- 可用参数有 `props.page`、`props.title`、`props.version`。表达式可以读页面状态。业务动作由 TS 处理，模板保持纯函数，避免读取时间、随机数、DOM、环境变量及密钥。只编译可信开发者的模板。
- 每个可见控件的编号只出现一次。暂不可用、处理中和只读的控件保留编号，框架自动附加状态和原因。编号来自当前页面，切页和筛选后可能变化。禁止手写操作编号。对外部输入使用内置组件或 `escapeData` 转义，避免文本中的方括号被误当成操作。
- 弹窗打开后仅显示顶层操作。组件在不适用的状态自动隐藏。表单可使用 `<Dialog />`，也可以按 [新增订单](../examples/commerce/pages/orders-new.ai.mdx) 的方式拆成描述、字段、明细和动作。两种写法同一状态只用一套。
- 在应用自己的 `defineRoutes` 中声明路径、标题、描述和可选模板，再把页面处理函数注册到 `defineApp` 的 `pages`。参考[任务路由](../examples/tasks/routes.ts)和[任务应用](../examples/tasks/app.ts)。未指定模板时使用[通用模板](../packages/ai-gui/src/mdx/default.ai.mdx)。订单示例的源码查看器使用路径去掉首个斜杠、其余斜杠换成短横线的文件名。
- 语义字段的值由 `defineRoutes` 的 `aiFields` 配置格式化，未配置时使用内置格式。编号、标签与日期范围等约束由框架附加，模板无需知道 React 使用何种输入控件。参考[语义字段接入指南](framework.md#语义字段与渲染解耦)。
- 应用自定义组件通过 `defineComponent` 注册，`renderAI` 返回纯文本。框架转义后自动添加编号。带导航的树页面模板需同时包含 `<Tree />` 和 `<Navigation />`。
- 新增共享 MDX 区块时，在 `createMarkdownComponents` 中定义并加入返回的 `components`。组件接收 MDX 属性，输出字符串。不支持的标签、缺失组件、重复或遗漏编号会抛出错误。

| 组件 | 作用 |
| --- | --- |
| Tree | 递归输出分区、行、文本、徽标、内置控件和已注册组件，参考[任务安排模板](../examples/tasks/pages/plan.ai.mdx) |
| Location、Menu | 路径、版本、弹窗层次和顶层功能目录 |
| Filters、Summary | 工具栏和汇总，可用 `title`、`note` 设置文案 |
| Table、Pagination | 列名、可操作行和分页，未变化行可压缩 |
| Description、Fields、Items、Actions | 表单说明、输入项、商品等明细、提交与取消 |
| Dialog | 上述四个表单区块的组合 |
| Navigation、BatchHint | 允许的导航及跨页批次提示 |

## 两种渲染方式

[默认配置](../ai-gui.config.ts) 为 `server`。地址参数 `render=server` 或 `render=client` 优先。两者均支持 `view=iframe` 和 `view=single`。人类页面的渲染容器与 AI 视图的渲染位置分别选择。

- 服务端直接把当前 Markdown 交给 Pi Agent，外部接口 `/ai/page` 也可独立使用。
- 客户端通过事件流获取页面状态，浏览器运行同一模板来生成 AI 视图。模型需要读页面时，服务端向发起任务的连接请求指定版本。浏览器用本地保存的历史版本生成全量或增量 Markdown 并回传。服务端检查请求、版本以及与服务端生成的内容是否一致，再把浏览器返回的文本交给 Pi。请求渲染时若客户端断线、超时或校验失败，任务将终止。操作回执由执行器生成。
- 本示例的客户端模式仍依赖服务端维护状态、计算校验副本、执行动作和调用 DeepSeek。密钥留在服务端。模型的页面输入只包含 Markdown，此外还会收到任务、必要的历史、提示和工具定义。
- 浏览器的 AI 视图总是展示当前完整页面。控制台的「调用明细」可以查看模型实际收到的增量内容。确认页强制使用全量。

## 验证

运行 `npm test` 做离线测试，运行 `npm run build` 做类型检查和生产构建。运行 `npm run verify:ai` 在独立内存会话中复测七个服务端场景，会消耗已配置的 DeepSeek 额度。浏览器可在「客户端」模式下输入相同任务，检查网络请求 `POST /ai/render` 及控制台明细。

本次实测使用原七项断言。两组都完成 18 次模型调用，服务端共 17,862 tokens，客户端共 17,885 tokens。表单取消场景的准备任务「新增客户」另计，分别为 3 次 2,609 tokens 和 2 次 1,784 tokens。模型输出存在波动，单次结果不代表性能差异。
