// Rule-based client. Only the Markdown page and version header are consumed.
const [id = '101', intent = '查询'] = process.argv.slice(2)
if (!/^\d+$/.test(id) || !['查询', '禁用', '启用'].includes(intent)) {
  throw Error('用法：node examples/agent.mjs 101 查询|禁用|启用')
}
const base = 'http://127.0.0.1:' + (process.env.PORT || 5173)
let version
let page
async function request(command) {
  const res = command ? await fetch(base + '/ai/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/markdown' },
    body: JSON.stringify({ command, version }),
  }) : await fetch(base + '/ai/page')
  page = await res.text()
  version = Number(res.headers.get('x-page-version'))
  if (!res.ok || !version) throw Error(page)
  console.log('v' + version, command || 'GET /ai/page')
}

function ref(label, text = page) {
  const match = text.match(new RegExp('\\[(\\d+)\\]' + label))
  if (!match) throw Error('当前页面没有可用的「' + label + '」操作')
  return match[1]
}

function row() {
  const found = page.split('\n').find(line => line.startsWith(id + ' '))
  if (!found) throw Error('用户不存在')
  return found
}

await request()
if (!page.startsWith('# 用户管理\n') && /\[\d+\]用户管理/.test(page)) await request('click(' + ref('用户管理') + ')')
if (!page.includes('# 用户管理\n')) throw Error('有未完成的表单或确认，请先处理')
await request('fill(' + ref('状态') + ', "全部")')
await request('fill(' + ref('搜索姓名或 ID') + ', "' + id + '")')
console.log(row())
if (intent !== '查询' && row().includes(']' + intent)) {
  await request('click(' + ref(intent, row()) + ')')
  if (!page.includes('（ID ' + id + '）') || !page.includes('# ' + intent + '用户\n')) {
    throw Error('确认页与请求不一致，已停止')
  }
  await request('click(' + ref('确认' + intent) + ')')
  console.log(row())
  if (!row().includes(']' + (intent === '禁用' ? '启用' : '禁用'))) throw Error('未能验证状态变更')
}
