# 第三方 CRM 应用

用一个客户登记表演示第三方开发、单文件交付和 Node.js 独立运行。示例只通过 npm 包的公开入口使用框架，无需模型密钥、数据库或仓库中的其他业务示例。

## 在仓库中运行

建议使用 Node.js 22.19+ 或 24+。首次使用在仓库根目录运行 `npm ci`。开发时运行 `npm run dev:crm`，打开 [Vite 首页](http://127.0.0.1:5194/)。Vite 直接加载 TypeScript 和 MDX，修改服务端代码后重新打开页面即可获得新上下文。

停止开发服务器，执行以下命令验证交付版本。

```sh
npm run build:crm
npm run start:crm
```

打开 [HTML 客户登记入口](http://127.0.0.1:5194/ai/crm/view)，点击「客户登记」，输入「李艾」后点击「登记」。在另一个终端运行以下脚本，体验同一页面的 Markdown 操作。

```sh
node examples/crm/client.mjs
```

脚本读取 [Markdown 首页](http://127.0.0.1:5194/ai/crm/page)，打开 `/customers`，根据示例的 `[登记](submit:2)` 提交姓名。成功后输出「已登记 李艾」和「客户名单 · 林晓、周宁、李艾」。每个客户端独立携带页面上下文，刷新入口会重新开始。可给服务和脚本设置相同的 `PORT` 改用其他端口。

## 用 CLI 直接预览

构建完成后，在仓库根目录运行以下命令，跳过自定义 Node 启动文件。

```sh
npx mdui serve ./examples/crm/dist/ai/crm.mjs --port 5194 --base-path /ai/crm
```

先停止占用 5194 的服务。这条命令使用模块内置的「示例公司」和空名单。要使用自定义数据，可以把 `{"company":"星河商贸","customers":["林晓","周宁"]}` 保存为 `crm.json`，追加 `--context ./crm.json`。CLI 的根地址跳转到 Markdown 页面，HTML 入口仍是 `/ai/crm/view`。只有服务端入口的项目可参考[库存盘点示例](../inventory/README.md)。

## 交付给另一个宿主

| 文件 | 由谁维护 |
| --- | --- |
| [src/mdui.ts](src/mdui.ts)、[src/menu.mdl.mdx](src/menu.mdl.mdx) | 第三方定义模块、业务页面和首页模板 |
| [vite.config.ts](vite.config.ts) | 第三方配置开发服务、Web 输出与 Node 模块输出 |
| `dist/ai/crm.mjs` | 第三方交付给宿主的唯一业务文件 |
| [host.mjs](host.mjs)、[server.mjs](server.mjs) | 宿主校验模块，注入公司和初始名单，选择挂载路径，启动 HTTP 服务 |
| [client.mjs](client.mjs) | 独立客户端，通过 HTTP 提交表单 |

仅将 `dist/web/` 作为静态目录公开。示例的独立服务把根路径重定向到服务端渲染的 HTML，运行时无需 Web 目录。宿主可将模块复制到自己的应用目录，使用兼容的 MDUI 和下列代码加载。

```js
import crm from './dist/ai/crm.mjs'
import { createModuleMiddleware } from '@linghao-ai/mdui/server'

const middleware = createModuleMiddleware(crm, {
  basePath: '/ai/crm',
  context: { company: '星河商贸', customers: ['林晓', '周宁'] },
})
```

完整的 `node:http` 适配见 [server.mjs](server.mjs)。只处理 Markdown 时，宿主安装 `@linghao-ai/mdui` 即可。打开 HTML 还需安装示例 [package.json](package.json) 中的 React、React DOM 和 lucide-react。服务仅监听本机，模块和模板须来自可信来源。

## 在仓库外独立开发

将示例源码复制到一个新目录。若使用尚未发布的工作区版本，先在仓库根目录执行 `npm run pack:framework`，再在新目录使用两个本地包安装依赖。下例中的 `REPO` 指向仓库根目录。

```sh
npm install "$REPO/linghao-ai-markdown-browser-0.5.0.tgz" "$REPO/linghao-ai-mdui-0.10.0.tgz"
npm run dev
```

停止开发服务后运行 `npm run build` 和 `npm start`。另开终端运行 `npm run demo`。使用已包含模块接口的已发布版本时，可直接按对应版本更新依赖并执行 `npm install`。

[模块契约、依赖与构建配置](../../docs/framework.md#第三方应用模块)
