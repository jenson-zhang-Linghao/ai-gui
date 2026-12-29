# MDL 与 MDSP

**MDUI 协议草案 v0.2** · [项目首页](../../README.md) · [English overview](../../README.en.md#protocol-drafts)

在一个用户列表中，「编辑」可以出现很多次。Agent 能看到「101 张三」旁边的 `[编辑](click:4)`，但换个筛选条件后，4 可能指向另一位用户。如何让一次点击准确作用在当前页面的目标上？两份规范用一条可解析的操作引用连接页面描述与业务执行。

| 规范 | 读者 | 实现时需要回答的问题 |
| --- | --- | --- |
| [**MDL** · Markdown Language](mdl.md) | 页面渲染器、解释器、Agent 工具作者 | 如何表示字段、选项、操作和状态？如何从原文得到模型可见的页面？ |
| [**MDSP** · Markdown Server Pages](mdsp.md) | 业务后端、HTTP 客户端作者 | 请求携带哪些数据？不同实例如何还原页面、校验目标并处理表单？ |
| [**完整报文**](example.md) | 准备联调的两端 | 从首次读取到提交失败再修正，具体收发哪些字节和字段？ |
| [**兼容性检查**](conformance.md) | 实现者与测试人员 | 换页、非法引用、旧版本、表单失败和跨实例请求应得到什么结果？ |

[MDUI Bridge v1](bridge.md) 单独定义跨域 iframe 与宿主之间的消息。MDL 和 MDSP 的报文保持不变。

## 谁解释页面，谁执行业务

```mermaid
flowchart LR
    H["人"] --> W["Web 浏览器"]
    W -->|"表单"| P["服务端页面程序"]
    P -->|"HTML"| W
    A["Agent / 脚本"] -->|"编号与业务字段"| B["MDL 解释器"]
    B -->|"MDSP · HTTP JSON"| P
    P -->|"MDSP · 回执与 MDL"| B
    B -->|"精简 Markdown"| A
```

- **页面程序**根据当前状态声明字段、操作和处理函数。例如，它为用户 101 声明一个编辑操作。人类视图可用同一套业务逻辑渲染 HTML。
- **解释器**维护这一页的引用表和上下文，解析链接、检查字段、发送请求并接收下一页。MarkdownBrowser 是一种实现。
- **Agent**根据用户意图选择本页操作。调用者也可以是规则脚本，无需模型、浏览器或图形桌面。

## 三种数据

以下例子来自订单实验台的编辑页。点击「原始 MD」可以看到定义，切回「AI 视图」可以执行操作。

![编辑用户时，左侧为 HTML 表单，中间为含 user.save 和目标 id 的 MDL 原文，右侧为点击编辑后的回执](edit-source.png)

| 在哪里 | 保存操作的表示 | 生效范围 |
| --- | --- | --- |
| 服务端返回的 MDL | `[保存][3]` 和 `[3]: action:user.save?id=101 "submit"` | 当前文档内部的引用关系 |
| Agent 看到的正文 | `[保存](submit:3)` 和 `[name:text]` | 当前决策，配合用户给出的姓名使用 |
| 解释器发出的 JSON | `"action":"user.save"`、`"params":{"id":"101"}`、`"fields":{"name":"张三丰"}`，以及版本和 view | 交给服务端校验和执行的一次请求 |

编号 3 只负责在这一页找到保存操作。记录 ID 101 来自引用的固定参数。字段 name 来自页面声明，字段值来自调用者。服务端必须从还原后的页面判断 `user.save` 和 `id=101` 这一组合是否有效。

## 同一页面的两个表单

在订单实验台打开「新增订单 → 选择商品」，切换到「原始 MD」。搜索词属于 `:::form search`，商品数量属于 `:::form selection`。切回「AI 视图」，点搜索词时只会打开搜索表单。点击数量字段时会看到当前商品页的数量和「确认选择」。解释器和服务端都按提交目标检查范围，发送的 JSON 结构保持不变。

## 在本机运行

建议使用 Node.js 22.19+ 或 24+。克隆仓库后，在根目录运行以下命令。

```sh
npm ci
npm run build:framework
node docs/protocol/demo.mjs
```

[完整示例](demo.mjs) 在本机启动临时 HTTP 服务。脚本读取台灯页面，从可见链接选出「切换」，用返回的编号点击，然后验证结果并关闭服务。没有外部网络请求或模型调用。输出节选如下。

```text
已关闭 [切换](click:1)
POST /mdui/action 200 {"version":2,"view":"[页面上下文]","action":"lamp.toggle","params":{"id":"7"}}
已切换
已点亮 [切换](click:1)
```

日志中的 `[页面上下文]` 是脱敏占位符。若要单独验证上一版 npm 包（输出前缀为 `/ai`），可在空目录中保存 [demo.mjs](demo.mjs)，再运行以下命令。

```sh
npm install @linghao-ai/mdui@0.8.1 @linghao-ai/markdown-browser@0.4.0
node demo.mjs
```

## 版本与范围

本目录是 MDUI 项目的公开草案。**v0.2** 标识文档版本，页面里的 **v3** 表示某份页面状态的版本。npm 包又各自独立版本化。[@linghao-ai/mdui 0.8.0](https://www.npmjs.com/package/@linghao-ai/mdui/v/0.8.0) 与 [MarkdownBrowser 0.3.0](https://www.npmjs.com/package/@linghao-ai/markdown-browser/v/0.3.0) 支持 v0.2 新增的 [form 容器](mdl.md#31-表单容器)，也支持没有容器的 v0.1 页面。

MDUI 0.8.0 和 MarkdownBrowser 0.3.0 还支持可选的 [MDL 文件字段](mdl.md#32-文件字段可选扩展) 与 [MDSP 文件传输](mdsp.md#24-文件传输可选扩展)。已使用普通 JSON 表单的应用可以继续按原有方式提交。

基础交互覆盖一个页面、一次选择、一次提交和一份新页面。普通文本与操作标记使用 Markdown，传输使用 HTTP 与 JSON。参考实现的 MDX 模板、React 组件、模型工具、任务队列、操作日志、实验台同步、加密格式和业务数据存储不构成跨实现依赖。v0.2 尚未定义能力发现、协议版本协商、身份认证和全局防重放。

**术语约定**　“必须”和“不得”表示互操作要求，“建议”表示默认实现选择，“可”表示扩展或可选行为。草案与参考实现的已知差异在[兼容性检查](conformance.md)中列出。
