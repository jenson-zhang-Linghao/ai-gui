# @linghao-ai/mdui-mcp

通过标准输入输出（stdio）让 MCP 客户端访问 MDUI 业务服务。每个 Server 创建自己的 MarkdownBrowser，模型只接收精简 Markdown、操作回执和必要的错误提示。无需 Chrome、React 或模型 SDK。

## 接入

使用 Node.js 22.19 或更高版本。把以下配置加入支持 stdio 的 MCP 客户端，将 `MDUI_URL` 改为业务服务的根地址。客户端会通过 `npx` 启动指定版本。

```json
{
  "mcpServers": {
    "crm": {
      "command": "npx",
      "args": ["-y", "@linghao-ai/mdui-mcp@0.2.0"],
      "env": { "MDUI_URL": "http://127.0.0.1:5173" }
    }
  }
}
```

也可用 `npm install -g @linghao-ai/mdui-mcp@0.2.0` 全局安装，设置 `command` 为 `mdui-mcp` 并省略 `args`。CLI 的 stdout 仅用于 MCP 消息。启动配置错误会写到 stderr 并以非零状态退出。

| 变量 | 设置 |
| --- | --- |
| `MDUI_URL` | 必填。指定可信业务根地址，只允许 HTTP 或 HTTPS，无路径、用户信息、查询参数或片段。远程服务请使用 HTTPS。 |
| `MDUI_BASE_PATH` | 可选。默认 `/mdui`。接入旧服务填 `/ai`，嵌套挂载可填 `/crm/api`。业务页面路径仍用 `/users` 等原路径。 |
| `MDUI_TOKEN` | 可选。由宿主注入业务访问令牌原值，CLI 自动加上 `Bearer ` 前缀。无认证的本地示例请省略该变量。 |

**每个独立任务和身份使用单独的子进程。** 同一个进程中的所有调用共享页面、草稿与文件引用。若宿主在多个对话间复用进程，请为需隔离的对话分别启动进程。切换账号时重启进程。`reset` 只重置草稿，`open` 在原会话中导航。

## Node.js 宿主

需要刷新令牌、提供文件或从现有页面继续时，宿主可为每个任务分别创建 Server，绑定各自的 transport。

```js
import { createMduiMcpServer } from '@linghao-ai/mdui-mcp'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

const server = createMduiMcpServer({
  url: businessOrigin,
  basePath: '/mdui',
  fetch: async (input, init) => {
    const headers = new Headers(init?.headers)
    headers.set('Authorization', 'Bearer ' + await session.getAccessToken())
    return fetch(input, { ...init, headers })
  },
})
await server.connect(new StdioServerTransport())
```

`businessOrigin` 和 `session` 由当前宿主提供。创建参数沿用 MarkdownBrowser 的 `headers`、`fetch`、`files`、`onDownload`、`start` 和 `onView`。宿主提供起始页面时先调用 `read`。每个 stdio 进程只能占用一对标准流。

[工具参数、授权边界和端到端示例](https://github.com/jenson-zhang-Linghao/mdui/blob/main/docs/mcp.md)
