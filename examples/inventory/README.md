# 纯 AI 应用 · 库存盘点

这个项目只有一个 [TypeScript 业务入口](src/mdui.ts)，使用 MDUI 内置的 Markdown 模板。无需 `index.html`、React、MDX 编译器、手写 HTTP 服务或模型密钥。

## 在仓库里运行

使用 Node.js 22.19+ 或 24+。首次使用在仓库根目录执行 `npm ci`。已安装旧版工作区依赖时，可用 `npm rebuild @linghao-ai/mdui` 更新本地命令链接。

```sh
npm run build:inventory
npx mdui serve ./examples/inventory/dist/ai/inventory.mjs
```

也可以用 `npm run start:inventory` 启动同一个预览服务。打开 [Markdown 首页](http://127.0.0.1:4173/mdui/page)，或在另一个终端运行 SDK 客户端。

```sh
node examples/inventory/client.mjs
```

[客户端](client.mjs)读取首页、打开 `/stock`，根据页面的 `[领用一件](click:1)` 点击操作 1。杭州仓的库存从 12 件变为 11 件。库存只保存在当前客户端的页面上下文中，重新运行脚本会创建新会话。按 Ctrl+C 停止服务。

## 更换仓库和接口路径

用 [context.json](context.json) 把初始仓库设为上海仓、库存设为 3 件。服务与客户端须使用同一端口和前缀。

```sh
npx mdui serve ./examples/inventory/dist/ai/inventory.mjs \
  --port 5195 --base-path /ai/inventory --context examples/inventory/context.json
```

在另一个终端运行以下命令，确认余量从 3 件变为 2 件。

```sh
PORT=5195 MDUI_BASE_PATH=/ai/inventory node examples/inventory/client.mjs
```

## 独立开发与交付

将示例目录复制到仓库外。使用工作区尚未发布的接口时，先在仓库根目录运行 `npm run pack:framework`，再在新项目中执行以下命令。`REPO` 指向仓库根目录。

```sh
npm install "$REPO/linghao-ai-markdown-browser-0.5.0.tgz" "$REPO/linghao-ai-mdui-0.10.0.tgz"
npm run build
npx mdui serve ./dist/ai/inventory.mjs
```

另开终端执行 `npm run demo`。[Vite 配置](vite.config.ts)中的 `build.aiOnly: true` 只生成 `dist/ai/inventory.mjs`。将该文件交付给已安装兼容 `@linghao-ai/mdui` 的宿主。宿主可以继续用 CLI 在本机预览，或调用 [createModuleMiddleware](../../docs/framework.md#宿主挂载) 接入现有服务。

只加载可信模块。CLI 会在本地 Node.js 进程里执行模块代码，不提供代码隔离。需要 HTML 和独立 Web 入口时可参考 [CRM 示例](../crm/README.md)。
