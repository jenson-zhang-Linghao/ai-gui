# AIML / AISP v0.2 兼容性检查

[协议中心](README.md) · [AIML](aiml.md) · [AISP](aisp.md) · [完整报文](example.md)

本页给出了第三方解释器和服务端可以复用的输入、预期行为与测试入口。可分别验证两个方向。实现解释器时用固定响应作为服务端，实现服务端时用真实的 MarkdownBrowser 驱动。无需接入大模型。

## 一、验证解释器

先给解释器一份完整的初始响应。

```http
HTTP/1.1 200 OK
Content-Type: text/markdown; charset=utf-8
X-Page-Version: 8

# 名片
/profile · v8 · view=ctx_8

:::form profile
[displayName:text] 姓名 = "张三" (必填)
[owner:text:locked] 创建人 = "管理员"
[保存][59]  [返回][83]
:::

[59]: action:entry.save?id=635&group=A%2BB "submit"
[83]: action:entry.close "click"
```

解释器必须把 `[保存](submit:59)` 和 `[返回](click:83)` 暴露给 Agent，并从正文去掉 `ctx_8` 和两条引用定义。每个用例都从同一份初始响应开始，不能沿用上一个用例里的编号。

| 用例 | 调用或输入变化 | 预期 |
| --- | --- | --- |
| C01 | `submit(59, { displayName: "张三丰" })` | 只发一次 POST，JSON 见下方。保留字符串 ID，`%2B` 解码为加号 |
| C02 | `click(83)` | 业务动作 `entry.close`，固定参数为空对象，省略 fields |
| C03 | `click(59)` 或 `submit(83, {})` | 发现类型错配，不发请求 |
| C04 | 尝试提交 owner 或未声明的 id | 拒绝只读或未知字段，不发请求 |
| C05 | 删除第 59 条定义，重复该定义，或把查询串改为 `id=635&id=42` | 拒绝整个文档，不自行挑选其中一条 |
| C06 | 把响应头版本改为 9，正文仍是 v8 | 拒绝错误版本，不交给模型 |
| C07 | 新页面把 83 重新定义为另一个目标 | 按最新一页解析。禁止从旧表取参数或重放先前的选择 |
| C08 | 已有操作等待响应时再次调用 | 参考 SDK 直接拒绝重叠请求，调用方应等待结果再决定下一步 |
| C09 | [双表单页](aiml.md#31-表单容器)中把 query 传给确认选择，或仅传 query 省略编号 | 本地拒绝，零请求 |
| C10 | 两个表单均有 name，各自有独立的提交链接 | 按提交编号选择字段，同一表单内重名则拒绝整页 |
| C11 | 嵌套、重名、未闭合、缺少 submit、容器外混入字段或 submit | 拒绝整页，保留上一份有效页面 |

C01 发送到 `POST /ai/action` 的预期 JSON 如下。比较解析后的对象，属性顺序与空白无关。

```json
{
  "version": 8,
  "view": "ctx_8",
  "action": "entry.save",
  "params": { "id": "635", "group": "A+B" },
  "fields": { "displayName": "张三丰" }
}
```

## 二、验证服务端

使用真实服务生成的上下文。示例中的 `ctx_8` 等短值无法直接通过真实业务服务的上下文校验。先执行一次有效请求作为基线，然后每次只改变一项。

| 用例 | 输入 | 预期 |
| --- | --- | --- |
| S01 | 不携带上下文的 `GET /ai/page` | 返回 200、Markdown 媒体类型、版本头和同版本的初始页面 |
| S02 | 直接提交 `"action":59` 或 `"command":"click(59)"` | 参考服务返回 400，不能凭数字分派 HTTP 操作 |
| S03 | 保持 view 但修改 version | 返回 409，不执行处理函数 |
| S04 | 给原目标附加一个不存在的固定参数，或换成当前页没有的 ID | 返回 409，不能只按动作名匹配 |
| S05 | 给 click 传入 fields | 返回 400，不能隐式修改数据 |
| S06 | 在表单内先填合法姓名，再给另一字段填非法值 | 返回失败回执，原业务状态保持不变。不得只提交合法的部分 |
| S07 | 同一次提交修改多个字段，反转 JSON 属性顺序 | 按页面声明顺序处理。成功时提交一次，产生相同业务结果 |
| S08 | 页面数据中存在字面文本 `[按钮][3]` | 用户数据不会产生可执行链接或新增字段 |
| S09 | 在实例 A 读页、实例 B 提交，在新实例 C 重新读取最新结果 | 相同配置下无需共享页面会话。C 可从最新上下文重建结果 |
| S10 | 旧版本号连同与它匹配的旧 view 一起重放 | 无共享存储模式可能允许分支。不能把版本检查当成全局防重放机制 |
| S11 | 直接构造请求，混入另一表单的字段或省略显式表单的动作 | 返回 400，在任何字段回调前拒绝，版本不变 |
| S12 | A、B 表单都有 name，B 还有未填的必填字段。提交 A | 只更新 A 的 name，B 不参与本次校验 |
| S13 | 同一表单有多个提交按钮 | 各自执行对应处理函数，字段范围相同 |

**错误类型必须区分。** 400 加 Markdown 回执表示可以展示业务失败页面。400 加 JSON 错误表示请求格式或操作组合有误。409 表示当前请求与页面不一致。网络超时意味着写入结果未知。在后三种情况下，禁止把错误文本当成成功页面，禁止自动重提写操作。

## 三、参考验证命令

从仓库根目录执行 `npm ci` 后运行以下命令。

```sh
npm run mdx
node --import tsx --test tests/protocol-example.test.ts tests/markdown-browser.test.ts tests/server-render.test.ts tests/stateless.test.ts tests/forms.test.ts
```

| 范围 | 对应测试 |
| --- | --- |
| 表单容器、同名字段与两端越界校验 | [forms.test.ts](../../tests/forms.test.ts) |
| 直接读取文档中的 HTTP 示例，检查编号、参数与响应 | [protocol-example.test.ts](../../tests/protocol-example.test.ts) |
| 同时打开两份页面、拒绝类型错配、保留有效页面 | [markdown-browser.test.ts](../../tests/markdown-browser.test.ts) |
| 服务端 HTML 与 Markdown、字段校验、草稿回滚和转义 | [server-render.test.ts](../../tests/server-render.test.ts) |
| 不同进程接力、作用域与版本检查、模型上下文隔离 | [stateless.test.ts](../../tests/stateless.test.ts) |

## 四、互操作限制

- 当前语法解析器按行工作，选项、禁用状态、核对提示和回执使用中文固定词。其他实现可以翻译页面内容，但直接翻译这些标记会改变解释结果。
- MarkdownBrowser 也能读取不带 view 的服务，用于已有会话或其他实现。AI-GUI 的无状态业务动作要求带回原始 view。跨实例互认依赖后端兼容的编码与配置。
- 参考服务为本机实验设计，限制 Host 和 Origin。生产接入需要自行处理鉴权、传输保护、请求限额和外部事务。
- 基础协议不要求实现批量选择器、增量响应、HTML 视图或 Pi 工具。请先用完整 Markdown 页面验证，再逐项启用扩展。
