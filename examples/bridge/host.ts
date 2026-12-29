import { MarkdownBrowser, parseForms } from '@linghao-ai/markdown-browser'
import { connectMarkdownBrowser, createHostBridge } from '@linghao-ai/mdui/bridge'

const frame = document.querySelector('iframe')!
const origin = document.querySelector<HTMLMetaElement>('meta[name=peer]')!.content
const status = document.querySelector('#status')!
const log = document.querySelector('#log')!
const input = document.querySelector<HTMLInputElement>('#name')!
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
let outcome = ''
const browser = new MarkdownBrowser({ url: location.origin, basePath: '/ai/crm' })
const bridge = createHostBridge({ iframe: frame, appCode: 'crm', origin })
function report(error: Error) {
  log.textContent = error.message
  log.className = 'error'
}
function run(job: () => Promise<unknown>) {
  log.className = ''
  job().catch(report)
}

async function register(current: MarkdownBrowser, name: unknown) {
  const save = parseForms(current.markdown).flat().find(link => link.kind === 'submit' && link.form === 'customer')
  if (current.page.path !== '/customers' || typeof name !== 'string' || save?.kind !== 'submit')
    throw Error('请先打开客户登记页并输入姓名')
  current.fill('name', name, 'customer')
  const result = await current.submit(save.ref)
  // Keep the raw business receipt local.
  outcome = result.ok ? '登记成功' : '登记失败，请检查姓名是否重复或为空'
  return result
}

const session = connectMarkdownBrowser(bridge, browser, {
  // Explicitly authorize three business intents. The iframe cannot pick an arbitrary ref or URL.
  actions: {
    openCustomers: current => {
      const link = parseForms(current.markdown).flat().find(item => item.kind === 'click' && item.label === '客户登记')
      if (current.page.path !== '/' || link?.kind !== 'click') throw Error('当前页无法打开客户登记')
      return current.click(link.ref)
    },
    register: (current, data) => register(current, data.name),
    back: current => current.back(),
  },
  project(page) {
    document.querySelector('#markdown')!.textContent = page.markdown
    document.querySelector('#version')!.textContent = 'v' + page.version
    const editing = page.path === '/customers'
    for (const id of ['back', 'highlight', 'focus']) button(id).disabled = !editing
    button('open').disabled = editing
    document.querySelector<HTMLFormElement>('form')!.hidden = !editing
    // This CRM template puts the public customer list on a single MDL line.
    const names = page.markdown.split('\n').find(line => line.startsWith('客户名单 · '))?.slice('客户名单 · '.length)
    const message = outcome
    outcome = ''
    return { names: names?.split('、') ?? [], message }
  },
  onError: report,
})

bridge.on('resize', ({ height }) => { frame.height = String(Math.min(height, 720)) })
bridge.on('navigate', ({ path }) => { log.textContent = 'iframe 已打开 ' + path })
bridge.on('change', ({ version }) => {
  if (!log.className) log.textContent = '双方已同步到 v' + version
})
bridge.on('error', ({ message }) => report(Error(message)))
bridge.on('action', () => { log.className = '' })
bridge.on('destroy', () => { status.textContent = '已断开' })

// Rehydrate a reloaded iframe from the current page without replaying a write.
let loaded = false
bridge.on('ready', () => run(async () => {
  await bridge.init({ company: '星河商贸' })
  if (loaded) await session.sync()
  else {
    await session.run(current => current.read())
    loaded = true
  }
  status.textContent = '已连接'
}))

button('open').onclick = () => run(() => session.run(current => current.open('/customers')))
button('back').onclick = () => run(() => session.run(current => current.back()))
button('read').onclick = () => run(() => session.run(current => current.read()))
button('highlight').onclick = () => run(() => bridge.highlight(1))
button('focus').onclick = () => run(() => bridge.focus(1))
document.querySelector('form')!.onsubmit = event => {
  event.preventDefault()
  const name = input.value
  run(async () => {
    const result = await session.run(current => register(current, name))
    if (result.ok) input.value = ''
    else report(Error(result.message))
  })
}
frame.addEventListener('load', () => { bridge.ready().catch(report) })
frame.src = origin
window.addEventListener('pagehide', () => bridge.destroy(), { once: true })
