import { createAgent } from './shared/adapters/pi-agent'
import { MarkdownBrowser } from '@linghao-ai/markdown-browser'

// This entry point intentionally imports no application, router or middleware.
async function main() {
  const [, , origin, ...args] = process.argv
  if (!origin) throw Error('用法：node agent.mjs <业务服务 URL> [任务]')
  const basePath = process.env.MDUI_BASE_PATH
  const task = args.join(' ').trim()
  if (!task) {
    const browser = new MarkdownBrowser({ url: origin, basePath })
    console.log(await browser.read())
    return
  }
  const agent = createAgent(origin, {
    note: (title, message) => console.log(title + '\n' + message),
  })
  if (!agent.status.ready) throw Error('请配置 DEEPSEEK_API_KEY')
  process.once('SIGINT', () => agent.stop())
  await agent.run(task, { basePath })
  if (agent.status.outcome === 'error') process.exitCode = 1
}
main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
