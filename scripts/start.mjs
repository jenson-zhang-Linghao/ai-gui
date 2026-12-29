// Start sibling processes for the local demos. Vite never imports the Agent.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const [, , command, ...args] = process.argv
function option(name) {
  const i = args.indexOf(name)
  return i < 0 ? args.find(value => value.startsWith(name + '='))?.split('=')[1] : args[i + 1]
}
const preview = command === 'preview'
const tasks = option('--mode') === 'tasks'
const port = Number(option('--port') ?? ((preview ? 4173 : 5173) + Number(tasks)))
const agentPort = port + 7
if (![port, agentPort].every(n => Number.isInteger(n) && n > 0 && n <= 65535) || port === agentPort)
  throw Error('请为业务和 Agent 配置两个不同的有效端口')

const vite = fileURLToPath(new URL('./bin/vite.js', import.meta.resolve('vite/package.json')))
const env = { ...process.env }
delete env.DEEPSEEK_API_KEY
delete env.PPTGEN_CONFIG_DIR
const app = spawn(process.execPath, [vite, ...(preview ? ['preview'] : []), '--host', '127.0.0.1',
  '--port', String(port), '--strictPort', ...args.filter((value, i) =>
    value !== '--port' && !value.startsWith('--port=') && args[i - 1] !== '--port' && value !== '--strictPort')],
  { env, stdio: 'inherit' })
const agentEnv = { ...process.env }
delete agentEnv.MDUI_VIEW_KEY
delete agentEnv.AI_GUI_VIEW_KEY
const agent = spawn(process.execPath, ['--import', 'tsx', 'examples/agent-server.ts',
  'http://127.0.0.1:' + port, String(agentPort), option('--mode') ?? 'commerce'], { env: agentEnv, stdio: 'inherit' })
let stopping = false
function stop() {
  stopping = true
  agent.kill()
  app.kill()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
app.on('exit', code => {
  if (!stopping) process.exitCode = code ?? 1
  stop()
})
agent.on('exit', () => {
  if (!stopping) console.warn('Agent 已退出。业务服务仍可用，可在另一终端单独启动 Agent。')
})
