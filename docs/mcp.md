# 第三方 Agent 通过 MCP 操作 MDUI

[首页](../README.md) · [配置与认证](../packages/mdui-mcp/README.md) · [MarkdownBrowser](../packages/markdown-browser/README.md) · [集成测试](../tests/mcp.test.ts)

```text
Agent 的 MCP 客户端
    │ stdio · tools/list、tools/call
    ▼
mdui-mcp 子进程
    └── MarkdownBrowser（当前页、引用表、草稿、文件）
            │ MDSP · GET /mdui/page、POST /mdui/action
            ▼
        MDUI 业务服务
```

业务根地址和前缀由宿主设置。例如 MDUI 挂载在 `https://crm.example.com/api/v2` 时，设置 `MDUI_URL=https://crm.example.com` 和 `MDUI_BASE_PATH=/api/v2`。默认前缀为 `/mdui`。连接 MDUI 0.8.1 时设置 `MDUI_BASE_PATH=/ai`。工具参数只传业务路径。

## 本地试用

1. 在仓库根目录运行 `npm ci`、`npm run build:mcp`。用 `node -p "require('node:path').resolve('packages/mdui-mcp/dist/cli.js')"` 获取入口的绝对路径。
2. 运行 `npm run dev:business` 并保持运行。默认业务地址是 `http://127.0.0.1:5173`。第三方 Agent 直接使用业务服务，无需启动示例中的 Pi Agent。
3. 按[客户端配置](../packages/mdui-mcp/README.md#接入)填写 `MDUI_URL`。使用本地源码时，将 `command` 改为 `node`，`args` 数组只填第 1 步得到的绝对路径。已有业务服务时可直接使用上面的 npm 包配置，跳过前两步。
4. 在客户端试试「打开用户管理，查张三的角色和关联订单，只查询」。通过 `tools/list` 应能看到下列 9 个工具。

| 工具 | 参数 | 行为 |
| --- | --- | --- |
| `open` | `path?` | 在当前业务系统内导航，默认首页 `/`，只接受站内路径 |
| `read` | 无 | 重读当前页，首次调用获取首页 |
| `click` | `ref` | 点击当前页的 `click:N`，只传正整数 N |
| `submit` | `ref?`、`fields?` | 按业务字段名一次提交，显式表单需指定 `submit:N` 的 N，独立筛选可省略 |
| `back` | 无 | 仅在当前页面声明 `back()` 时使用 |
| `fill` | `name`、`value`、`form?` | 在本地暂存字符串、数值、布尔值或文件引用 |
| `select` | `name`、`value`、`form?` | 暂存当前字段提供的选项文本 |
| `clear` | `name`、`form?` | 在本地暂存空字符串 |
| `reset` | `form?` | 撤销指定表单的草稿，省略时撤销本页所有草稿 |

## 一次改名

以下是示例初始数据下的三次 `tools/call` 参数。每次等待结果再选择下一步，编号只在当前页有效。

```json
{"name":"open","arguments":{"path":"/users"}}
```

找到用户 101 所在行的 `[编辑](click:4)` 后调用

```json
{"name":"click","arguments":{"ref":4}}
```

编辑页的 `:::form edit` 中有 `[name:text]` 和 `[保存](submit:3)`。用户已授权改名时提交

```json
{"name":"submit","arguments":{"ref":3,"fields":{"name":"张三丰"}}}
```

检查返回的成功回执和用户列表。只想预览时，先用 `fill` 暂存，之后用 `submit` 提交编号或用 `reset` 撤销。同名字段存在于多个表单时，编辑草稿要指定 `form`。提交时由编号确定表单，显式字段覆盖同名草稿。

## 会话、凭证和错误

- 一个 stdio 进程对应一个会话。跨对话共享进程会共享业务进度。宿主为不同任务或账号启动不同进程，关闭进程后本地草稿与文件引用释放。实验台网页另有自己的会话。
- 认证凭证通过宿主注入，工具不接受业务地址、请求头、原始 view 或任意 HTTP 请求。业务服务负责用户鉴权、操作权限和写入幂等。宿主应在重要写操作前请求用户确认。
- 工具返回 `content` 中的一段文本，页面已经过解释器处理。点击和提交同时返回回执与页面。业务校验失败时 `isError` 为 true，可按返回页面修正。遇到 401 或 403 时检查宿主身份与权限。遇到 409 时核对进度并重新建立会话。
- 同一会话拒绝重叠调用。取消或网络异常后，服务端可能已完成写入，应先核对业务结果。服务器不会自动重试。
- 下载通过 `click` 或 `submit` 完成，结果内含文件名、大小与会话引用，例如 `file_1`。可将引用提交给文件字段。CLI 不读取任意本机路径或远程文件 URL。授权外部文件、持久化下载请使用 [Node.js 宿主接口](../packages/mdui-mcp/README.md#nodejs-宿主)。

运行 `npm test` 可用官方 MCP 客户端和本地业务服务验证完整流程，无需模型密钥。
