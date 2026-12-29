# MDUI

[简体中文](README.md) · [Framework source](packages/mdui/src) · [Package examples](packages/mdui/README.md)

MDUI is a TypeScript framework for building applications that people and AI agents can operate together. The server renders one page definition as HTML for people and Markdown with numbered actions for agents. Both use the same server-side state, validation rules and page version.

The Agent uses HTTP and Markdown. It needs no graphical browser, DOM access or screen automation. The visual console is optional.

![User management, numbered Markdown actions and execution receipts](docs/users.png)

| Package | Purpose |
| --- | --- |
| [@linghao-ai/mdui](https://www.npmjs.com/package/@linghao-ai/mdui) | Server-side page programs, action handling, HTML and Markdown rendering |
| [@linghao-ai/markdown-browser](https://www.npmjs.com/package/@linghao-ai/markdown-browser) | Dependency-free interpreter that resolves numbered links and submits business fields |
| [@linghao-ai/mdui-mcp](https://www.npmjs.com/package/@linghao-ai/mdui-mcp) | Stdio server for third-party MCP clients. Each process owns one MarkdownBrowser and one business identity. |

For [MCP access](docs/mcp.md), configure the client to launch `npx -y @linghao-ai/mdui-mcp@0.2.0` over stdio. Set `MDUI_URL` to the business origin, for example `http://127.0.0.1:5173`, and pass an optional bearer token in `MDUI_TOKEN` through the host. Start a separate process for each independent task or user. The first call to `open` with `{}` returns the home page.

Run `npm run dev:bridge` to try the [cross-origin CRM](examples/bridge/README.md) at [127.0.0.1:5210](http://127.0.0.1:5210/). The host uses one MarkdownBrowser for both sides. The iframe receives selected display data and sends versioned actions. See the [Bridge protocol](docs/protocol/bridge.md).

The [inventory example](examples/inventory/README.md) uses `build.aiOnly: true` to build a Node module without HTML, React or an MDX compiler. Run `npm run build:inventory`, then `npx mdui serve ./examples/inventory/dist/ai/inventory.mjs`. Run `node examples/inventory/client.mjs` in another terminal to inspect stock and take one item. The local CLI accepts `--port`, `--base-path` and `--context` (a JSON file). Only load trusted modules.

The [CRM example](examples/crm/README.md) builds a Web entry and a single Node module. Run `npm run build:crm` and `npm run start:crm`, then run `node examples/crm/client.mjs` in another terminal to register a customer. The host mounts `examples/crm/dist/ai/crm.mjs` with `createModuleMiddleware` and supplies the MDUI runtime. Only serve `dist/web/` as static files.

Run `npm run dev:files` and open the [file demo](http://127.0.0.1:5193/files) to download a template, submit it for validation and export the result. MarkdownBrowser 0.3.0 supports local drafts and file references. MDUI 0.8.0 handles multipart uploads and attachment responses through the existing `submit` and `click` links.

MarkdownBrowser 0.4.0 supports [per-instance headers and custom fetch](packages/markdown-browser/README.md#自定义请求头和-fetch). MDUI 0.8.1 pins this version.

## Business API prefix

MDUI 0.10.0, MarkdownBrowser 0.5.0 and mdui-mcp 0.2.0 default to `/mdui`. Pass the same `basePath` to the middleware, browser and React client. Set `MDUI_BASE_PATH` for the MCP CLI. To connect to a server using the legacy prefix, explicitly select `/ai`. Only the configured prefix is mounted. Application routes such as `/ai/customers` are available with the default mount.

## Protocol drafts

MDL v0.2 supports `:::form name` blocks ending in `:::`. Each submit link accepts only fields from its own block. The interpreter and server check this independently. The HTTP payload stays the same. See the [two-form example](docs/protocol/mdl.md#31-表单容器).

[MDL (Markdown Language)](docs/protocol/mdl.md) defines a Markdown page, fields, action references and interpreter behavior. [MDSP (Markdown Server Pages)](docs/protocol/mdsp.md) defines the HTTP exchange, server-side page reconstruction, action handling and rendering. The [worked example](docs/protocol/example.md) follows one user edit through validation and submission. Both v0.2 drafts are in Chinese. See the [protocol guide](docs/protocol/README.md) and [compatibility checklist](docs/protocol/conformance.md).

For example, a server might return this excerpt from a user form.

```md
:::form edit
[name:text] 姓名 = "张三" (必填)
[保存][3]
:::

[3]: action:user.save?id=101 "submit"
```

The interpreter presents `[保存](submit:3)` to the Agent. When the Agent chooses `submit(3, { name: "张三丰" })`, the interpreter resolves `user.save` and ID `101`, attaches the current version and opaque view, and submits one JSON request. The server reconstructs the page, verifies the target and returns a receipt with a fresh page. A number can point to a different operation on the next page.

## Quick start

Use Node.js 22.19+ or 24+ and npm. Run these commands from a terminal.

```sh
git clone https://github.com/jenson-zhang-Linghao/mdui.git
cd mdui
npm ci
npm run dev
```

The [commerce example](http://127.0.0.1:5173/) opens on a menu of order, customer, reporting and user management pages. For a smaller example, run `npm run dev:tasks` in a second terminal and open the [task list](http://127.0.0.1:5174/tasks) or the [agent console](http://127.0.0.1:5174/tasks?view=agent). Both demos have Chinese interfaces.

Each tab carries its own encrypted view. Replicas reconstruct state from deterministic initial data and changes in the request. Configure identical `MDUI_VIEW_KEY` values (32 random bytes in Base64) for all business workers. For npm versions up to 0.8.1, see the [legacy key setting](packages/mdui/README.md#旧项目迁移). Without a configured key, restarting invalidates old contexts. Replaying a valid earlier view can create an independent branch. Run these examples locally with simulated data.

### Run without a graphical browser

From the repository root after `npm ci`, run the [minimal example](docs/protocol/demo.mjs). It starts a temporary HTTP service, reads a lamp page, selects the toggle by its visible label, checks the new state and exits. No model key is needed.

```sh
npm run build:framework
node docs/protocol/demo.mjs
```

## Try a task without a model

1. Open the task list. The **添加** (Add) button is disabled and the corresponding Markdown action explains that the task title is missing.
2. Type a title in the **任务内容** field. The browser button and Markdown action both become available.
3. Click the numbered Add action in the Markdown view. The new task appears on the left and the console shows the command and result.
4. Open **任务安排** (Schedule). A person can use a date picker while an agent can fill the same field with a `YYYY-MM-DD` string.

Switch from **AI 视图** to **原始 MD** to inspect the raw Markdown and numbered action definitions. The view is collapsed by default. Copy includes the full context.

Open `/mdui/view` for the standalone HTML form. It works with JavaScript disabled. Form posts to `/mdui/ui-action` return HTML. Agents read `/mdui/page` and post to `/mdui/action` for Markdown without a connected browser.

The console accepts local commands such as `read()` and `open("/tasks")`. The standalone [MarkdownBrowser](packages/markdown-browser/README.md) owns the current Markdown, references and version. The model sees short links like `[添加](submit:2)`. Calling `browser.submit(2, { title: "Prepare report" })` resolves the number locally and sends one business request, e.g. `{"version":2,"view":"...","action":"task.add","params":{},"fields":{"title":"Prepare report"}}`. The interpreter keeps the view between requests. The model never needs the encrypted context or the definitions.

## Optional model integration

The demo starts two Node processes. The browser connects to the business app on 5173 and the Agent on 5180 (5174 and 5181 for tasks). To manage them separately, run `npm run dev:business` and then `npm run dev:agent -- http://127.0.0.1:5173 5180` in another terminal. The Agent owns `/ai/task`, `/ai/stop` and `/ai/status`. The browser reads business snapshots and subscribes to Agent events. Manual operations remain available while the Agent is offline.

Run `npm run build:agent` to create a standalone Node service and CLI in `dist-agent/`. Start the service with `node dist-agent/server.mjs http://127.0.0.1:5173 5180`. Run `node dist-agent/agent.mjs http://127.0.0.1:5173` to read the current Markdown without a model call. With a configured model, append a quoted task to operate one visible link at a time. Both the service and the CLI use only `GET /mdui/page` and `POST /mdui/action` for business operations.

The [shared adapters](examples/shared/adapters) connect Pi Agent to DeepSeek. To enable natural language tasks, set `DEEPSEEK_API_KEY` in the Agent environment before starting the demo. Never commit a key. Model requests send the task, recent action history and Markdown page content to DeepSeek and may incur charges. Manual commands and script playback run locally.

## Project layout

| Path | Purpose |
| --- | --- |
| [packages/markdown-browser](packages/markdown-browser) | Dependency-free client SDK for scripts, agents and the Markdown panel |
| [packages/mdui](packages/mdui) | Standalone ESM package with TypeScript declarations, page definitions, renderers, server middleware and Vite integration |
| [examples/commerce](examples/commerce) | Multi-page workflow with draft orders, product selection, coupons and confirmation |
| [examples/tasks](examples/tasks) | Task lists, semantic date fields and a custom React renderer |
| [examples/shared](examples/shared) | Agent adapters, task input and usage details shared by both demos |
| [tests](tests) | Framework and demo tests, including simulated model responses |

## Build and verify

```sh
npm test
npm run build
npm run build:tasks
npm run pack:framework
npm run test:package
```

The demos use the local npm workspace. To use the framework in another project, run `npm install @linghao-ai/mdui`. The unscoped `mdui` package belongs to a different project. You can also install both local archives with `npm install ./linghao-ai-markdown-browser-0.5.0.tgz ./linghao-ai-mdui-0.10.0.tgz`. The core and Node session work without React or a model provider. See the [package guide](packages/mdui/README.md) for the optional entry points and runnable Node examples.

Use `npm run preview` or `npm run preview:tasks` to serve the builds with the required Node middleware. Static hosting alone cannot run the session and action endpoints.
