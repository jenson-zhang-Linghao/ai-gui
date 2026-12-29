# @linghao-ai/markdown-browser

用一个实例访问一个 AI GUI 业务服务，执行当前 Markdown 中声明的操作。ESM 包包含 TypeScript 声明，使用标准 Fetch API，无运行时依赖。以下示例使用 Node.js 22 和本仓库的订单实验台。

```sh
npm install @linghao-ai/markdown-browser
```

参阅 [AIML 页面标记](https://github.com/jenson-zhang-Linghao/ai-gui/blob/main/docs/protocol/aiml.md) 和 [完整 HTTP 示例](https://github.com/jenson-zhang-Linghao/ai-gui/blob/main/docs/protocol/example.md)。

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
