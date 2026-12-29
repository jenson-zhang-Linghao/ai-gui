// A rule-based policy over the same browser used by the model.
import { MarkdownBrowser, parseLine } from '@linghao-ai/markdown-browser'

const [id = '101', intent = '查询'] = process.argv.slice(2)
if (!/^\d+$/.test(id) || !['查询', '禁用', '启用'].includes(intent)) {
  throw Error('用法：node examples/agent.mjs 101 查询|禁用|启用')
}
const browser = new MarkdownBrowser({ basePath: process.env.MDUI_BASE_PATH, url: 'http://127.0.0.1:' + (process.env.PORT || 5173) })

async function run(operation) {
  const receipt = await operation
  if (!receipt.ok) throw Error(receipt.message)
  console.log('v' + receipt.page.version, receipt.command)
}

function ref(label, text = browser.markdown) {
  const link = text.split('\n').flatMap(parseLine).find(t => t.kind === 'click' && t.label === label && !t.blocked)
  if (!link) throw Error('当前页面没有可用的「' + label + '」操作')
  return link.ref
}

function row() {
  const found = browser.markdown.split('\n').find(line => line.startsWith(id + ' '))
  if (!found) throw Error('用户不存在')
  return found
}

await browser.read()
if (browser.page.title !== '用户管理') await run(browser.click(ref('用户管理')))
if (browser.page.title !== '用户管理') throw Error('有未完成的表单或确认，请先处理')
await run(browser.submit({ status: '全部', query: id }))
console.log(row())
if (intent !== '查询' && row().includes('[' + intent + '](click:')) {
  await run(browser.click(ref(intent, row())))
  if (!browser.markdown.includes('（ID ' + id + '）') || browser.page.title !== intent + '用户') {
    throw Error('确认页与请求不一致，已停止')
  }
  await run(browser.click(ref('确认' + intent)))
  console.log(row())
  if (!row().includes('[' + (intent === '禁用' ? '启用' : '禁用') + '](click:')) throw Error('未能验证状态变更')
}
