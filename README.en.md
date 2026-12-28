# AI-GUI

[简体中文](README.md) · [Framework source](packages/ai-gui/src) · [Package examples](packages/ai-gui/README.md)

AI-GUI is a TypeScript framework for building applications that people and AI agents can operate together. A single page definition produces a React interface and a Markdown view with numbered actions. Both use the same server-side state, validation rules and page version.

![Order dashboard, Markdown view and agent console](docs/stats.png)

## Quick start

Use Node.js 22.19+ or 24+ and npm. Run these commands from a terminal.

```sh
git clone https://github.com/jenson-zhang-Linghao/ai-gui.git
cd ai-gui
npm ci
npm run dev
```

The [commerce example](http://127.0.0.1:5173/) opens on a menu of order, customer, reporting and user management pages. For a smaller example, run `npm run dev:tasks` in a second terminal and open the [task list](http://127.0.0.1:5174/tasks) or the [agent console](http://127.0.0.1:5174/tasks?view=agent). Both demos have Chinese interfaces.

Each server keeps its own in-memory session. Tabs connected to the same server share changes. Restarting the server resets demo data. Run these examples locally with simulated data.

## Try a task without a model

1. Open the task list. The **添加** (Add) button is disabled and the corresponding Markdown action explains that the task title is missing.
2. Type a title in the **任务内容** field. The browser button and Markdown action both become available.
3. Click the numbered Add action in the Markdown view. The new task appears on the left and the console shows the command and result.
4. Open **任务安排** (Schedule). A person can use a date picker while an agent can fill the same field with a `YYYY-MM-DD` string.

The console accepts local commands such as `read()` and `open("/tasks")`. Read the current page before using `click(ref)` or `fill(ref, "value")`. A reference is local to its page version. The server checks each step in a batch against the latest state, rejects unavailable actions and stops at confirmation boundaries.

## Optional model integration

The [shared adapters](examples/shared/adapters) connect Pi Agent to DeepSeek. To enable natural language tasks, set `DEEPSEEK_API_KEY` in the server environment before starting the demo. Never commit a key. Model requests send the task, recent action history and Markdown page content to DeepSeek and may incur charges. Manual commands and script playback run locally.

## Project layout

| Path | Purpose |
| --- | --- |
| [packages/ai-gui](packages/ai-gui) | Standalone ESM package with TypeScript declarations, page definitions, renderers, server middleware and Vite integration |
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

The demos use the local npm workspace. To use the framework in another project, copy the generated archive there and run `npm install ./ai-gui-0.4.0.tgz`. The core and Node session work without React or a model provider. See the [package guide](packages/ai-gui/README.md) for the optional entry points and runnable Node examples.

Use `npm run preview` or `npm run preview:tasks` to serve the builds with the required Node middleware. Static hosting alone cannot run the session and action endpoints.
