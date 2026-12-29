# @linghao-ai/markdown-browser

用一个实例访问一个 MDUI 业务服务，执行当前 Markdown 中声明的操作。ESM 包包含 TypeScript 声明，使用标准 Fetch API，无运行时依赖。以下示例使用 Node.js 22 和本仓库的订单实验台。

```sh
npm install @linghao-ai/markdown-browser
```

参阅 [MDL 页面标记](https://github.com/jenson-zhang-Linghao/mdui/blob/main/docs/protocol/mdl.md) 和 [完整 HTTP 示例](https://github.com/jenson-zhang-Linghao/mdui/blob/main/docs/protocol/example.md)。

```js
import { MarkdownBrowser } from '@linghao-ai/markdown-browser'

const browser = new MarkdownBrowser({ url: 'http://127.0.0.1:5173' })
await browser.open('/users')
console.log(browser.markdown)

// 示例初始数据中，101 张三的编辑链接为 click:4。
const edit = await browser.click(4)
if (!edit.ok) throw Error(edit.message)

// 编辑页声明 [name:text] 和 [保存](submit:3)。
const saved = await browser.submit(3, { name: '张三丰' })
if (!saved.ok) throw Error(saved.message)
console.log(saved.page.markdown)
```

## 业务接口前缀

从 0.5.0 起，请求默认发送到 `/mdui/page` 和 `/mdui/action`。`url` 只填写 HTTP 或 HTTPS 根地址，`basePath` 与服务端挂载点一致。例如 `new MarkdownBrowser({ url: origin, basePath: '/crm/api' })`。访问 MDUI 0.8.1 等旧服务时显式指定 `basePath: '/ai'`。业务路径保持原样，仍可调用 `browser.open('/users')`。

## 自定义请求头和 fetch

从 0.4.0 起，每个 `MarkdownBrowser` 可以独立设置 `headers` 和 `fetch`，两项均可省略。接入 CRM 时，可以在创建实例时传入当前用户的访问令牌。

```js
const browser = new MarkdownBrowser({
  url: businessOrigin,
  headers: { Authorization: `Bearer ${token}` },
})
await browser.open('/customers')
```

如果会话需要续期，可通过自定义 `fetch` 在每次请求前取最新令牌。以下示例中，宿主的 `session` 绑定当前用户，`getAccessToken()` 负责按需刷新令牌。

```js
const browser = new MarkdownBrowser({
  url: businessOrigin,
  fetch: async (input, init) => {
    const headers = new Headers(init?.headers)
    headers.set('Authorization', `Bearer ${await session.getAccessToken()}`)
    return fetch(input, { ...init, headers })
  },
})
await browser.open('/customers')
```

- `headers` 接受标准 `HeadersInit`，支持对象、键值对数组和 `Headers`。构造时复制，每个请求再单独复制。请求默认使用 `credentials: 'omit'`，登录凭证由宿主通过 Authorization 请求头提供。
- SDK 对读取和操作接口 统一设置 `Accept: text/markdown`，JSON 请求使用 `Content-Type: application/json`。GET 和文件上传时会移除手工指定的 Content-Type，由 Fetch 自动生成 multipart 边界。
- `fetch` 默认为 `globalThis.fetch`。需要动态获取凭证时可在回调中更新请求头。请保留原请求的 URL、请求体、取消信号和禁止重定向的设置。SDK 的 `trace` 不记录请求头，不要在自定义回调中输出凭证。
- 业务服务返回 HTTP 401 或 403 时，SDK 抛出带状态码的错误，不自动重试。切换用户时创建新实例，避免复用上一位用户的页面上下文和草稿。

## 分步填写

从 0.3.0 起，解释器支持分步填写和一次提交。沿用上面的示例，在点击编辑之后、保存之前运行下面的代码。

```js
browser.fill('name', '张三丰')
browser.select('role', '编辑员')
console.log(browser.markdown) // 显示新值和「本地草稿（未提交）」

browser.clear('name')        // 暂存空字符串
browser.reset('edit')        // 撤销该表单的所有本地修改
browser.fill('name', '张三丰')
browser.select('role', '编辑员')
const receipt = await browser.submit(3) // 只有这一步向业务服务发送请求
```

| 同步方法 | 行为 |
| --- | --- |
| `fill(name, value, form?)` | 为文本、搜索、日期、数字或布尔字段暂存字符串、有限数字或布尔值 |
| `select(name, value, form?)` | 为 `select`、`enum` 字段选择已声明的选项 |
| `clear(name, form?)` | 显式填入空字符串，选择字段仍受可选值限制 |
| `reset(form?)` | 恢复该表单的服务端原值，省略表单名会撤销本页所有本地修改 |

- 同名字段必须指定表单，例如 `browser.fill('name', '张三', 'edit')`。字段锁定、选项无效或请求进行中时，这些方法同步抛出 `InvalidSelection`。业务校验由服务端执行。
- `submit(3)` 和 `execute({ action: 3 })` 只提交编号 3 所属表单的草稿。直接传入的同名字段优先。无容器的筛选页可执行 `browser.fill('query', '101')` 后调用 `await browser.submit()`。
- 草稿只保存在当前实例。读取 `browser.markdown` 或 `browser.page.markdown` 可以预览，版本、引用及服务端提示保持原样。点击、返回和重读都不附带草稿。同版本同正文的重读和校验失败保留草稿。成功执行普通操作或收到不同页面后会丢弃旧页的全部草稿，包括其他表单的草稿。

## 文件传输

在 [MDUI 仓库](https://github.com/jenson-zhang-Linghao/mdui) 运行 `npm run dev:files`，以下代码使用示例初始页的编号。实际调用时应以当前 MDL 为准。

```js
import { MarkdownBrowser } from '@linghao-ai/markdown-browser'

const browser = new MarkdownBrowser({ url: 'http://127.0.0.1:5193' })
await browser.open('/files')
const template = await browser.click(1)
browser.fill('attachment', template.download.ref)
const checked = await browser.submit(3)
if (!checked.ok) throw Error(checked.message)
const report = await browser.submit(5, { title: '今日订单' })
const file = browser.getFile(report.download.ref)
console.log(file.name, file.size)
```

- 宿主也可直接调用 `browser.fill('attachment', file)`，或 `browser.submit(3, { attachment: file })`。使用 Web 标准 `File` 对象。通过构造参数 `files: new Map([['input_1', file]])` 授权后，Agent 可以传 `attachment: 'input_1'`。引用只在本实例内有效。
- 选择文件不发 HTTP。提交时将普通字段和文件打包成一次 multipart 请求。每个文件字段接收一个文件，单次上传总量及单次下载各限 10 MiB。文件上传前检查允许类型、大小、归属与锁定状态。
- 下载保留页面、版本和草稿。宿主可通过 `onDownload(file, info)` 接收文件，或使用 `browser.getFile(ref)` 取回。SDK 在实例内存中保留文件，默认不写磁盘。模型只需要文件名、大小、类型与引用。每个任务应单独创建实例，任务完成后释放。

## 接口

每次操作都要重新查看当前页面。编号由页面分配，同一编号在其他页面可能指向不同记录。解释器从当前 Markdown 引用解析业务动作和固定参数，校验字段，附上版本和页面上下文，一次发送整个表单。

| 接口 | 行为 |
| --- | --- |
| `await browser.open('/users')` | 首次获取业务首页，再按需打开同一服务内的路径 |
| `await browser.read()` | 获取或重读当前页面，返回精简 Markdown 字符串 |
| `browser.markdown`、`browser.page` | 本地读取正文或只读页面信息，无网络请求 |
| `await browser.click(4)` | 执行当前页的 click 链接 |
| `await browser.submit(3, { name: '张三丰' })` | 提交指定表单，未修改的字段可省略 |
| `await browser.submit({ query: '101' })` | 应用无容器页面的独立筛选或字段 |
| `await browser.back()` | 执行页面声明的 back() |
| `await browser.execute({ action: 3, fields: { name: '张三丰' } })` | 给单工具 Agent 的入口，按当前链接类型分派。点击时只传 action |

`:::form 名称` 与独占一行的 `:::` 定义表单。`browser.submit(编号, fields)` 只接受该编号所在表单的可写字段，搜索也一样。不同表单可以有同名字段。传入表单外字段或省略显式表单的编号会抛出 `InvalidSelection`，不会发出请求。`parseForms(browser.markdown)` 返回按行分组的标记，标记的 `form` 属性表明归属。`parseLine` 仅用于单行展示。

操作返回 `{ ok, command, message, page }`。业务校验失败会返回 `ok: false` 和服务端回执。非法选择、并发调用抛出 `InvalidSelection`。网络错误、版本冲突和无效响应会抛异常，解释器不会自动重试写操作。

构造参数中 `url` 为受信任的业务根地址。可传入 `signal` 取消任务，用 `start: { version, view }` 从宿主页面继续，用 `onView(view)` 同步成功操作后的上下文。仅向模型传入 `browser.markdown`。可选的 `trace` 回调提供请求大小、状态和隐藏 view 的请求体，业务字段仍可能包含敏感信息。

内嵌 AI 视图已有传输层时，可用 `prepareAction(rawMarkdown, version, request)` 生成请求体。底层语法函数由 `@linghao-ai/markdown-browser/protocol` 导出。
