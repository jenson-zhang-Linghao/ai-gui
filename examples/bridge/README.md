# 跨域 iframe 与 MarkdownBrowser

在第三方项目中运行 `npm install @linghao-ai/mdui@0.10.0 @linghao-ai/markdown-browser@0.5.0`，从 `@linghao-ai/mdui/bridge` 导入桥接接口。

在本仓库根目录运行完整示例。

```sh
npm ci
npm run dev:bridge
```

打开 [宿主工作台](http://127.0.0.1:5210/)。宿主和 CRM 分别监听 127.0.0.1 的 5210 和 5211 端口。按 Ctrl+C 同时停止两个服务。脚本启动前构建两个页面，修改后重新运行。

1. 左侧点击「打开登记页」，使用「高亮姓名」和「聚焦姓名」控制右侧表单。
2. 在左侧输入「苏杭」并提交，再在右侧登记「张扬」。两侧分别显示 Markdown 和 CRM 名单，页面版本保持一致。
3. 从右侧返回菜单，再点击「客户登记」。宿主从当前 Markdown 解析点击编号。重复登记同一姓名时，后端拒绝写入，输入框保留原值。
4. 单独刷新 iframe。宿主重新同步现有页面，无需重新登记。刷新整个宿主页会创建新会话。

| 文件 | 作用 |
| --- | --- |
| [host.ts](host.ts) | 持有 MarkdownBrowser，串行执行双方操作，校验业务意图并提取展示字段 |
| [app.ts](app.ts) | 独立前端接收展示数据，报告导航、操作、尺寸和错误 |
| [server.mjs](server.mjs) | 仅在宿主端挂载 CRM 模块，为两端配置不同的 CSP 和固定的对端源 |
| [browser.test.mjs](browser.test.mjs) | 真实浏览器验证版本、登记、失败、重载、请求路由和消息边界 |

业务请求只走宿主的 `GET /ai/crm/page` 和 `POST /ai/crm/action`。示例从 CRM 模板的「客户名单」行提取展示内容，真实项目应按自己的数据格式实现 `project`。生产环境从可信部署配置提供双方源，不要从未校验的 URL 参数推导。

## 验证

```sh
npm test
npx playwright install chromium
npm run test:bridge
```

已有 Chrome 时，可以跳过下载并使用 `BRIDGE_BROWSER=chrome npm run test:bridge`。浏览器测试自动分配两个空闲端口，结束后关闭服务。普通 `npm test` 运行协议测试，无需浏览器。

[Bridge 协议与双方接入代码](../../docs/protocol/bridge.md)
