import { createAppBridge, type BridgePage } from '@linghao-ai/mdui/bridge'

const origin = document.querySelector<HTMLMetaElement>('meta[name=peer]')!.content
const app = createAppBridge({ appCode: 'crm', origin })
const article = document.querySelector('article')!
const input = document.querySelector('input')!
const notice = document.querySelector('#notice')!
const open = document.querySelector<HTMLButtonElement>('#open')!
let current: BridgePage | undefined

let displayedPath = ''
function navigate(path: string) {
  if (path !== '/' && path !== '/customers') throw Error('未知页面')
  open.hidden = path !== '/'
  document.querySelector<HTMLElement>('#customers')!.hidden = !open.hidden
  if (current && displayedPath !== path) app.emit('navigate', { path, version: current.version })
  displayedPath = path
}
function display(page: BridgePage) {
  if (current && page.version < current.version) throw Error('忽略过期快照')
  const names = page.data?.names
  if (!Array.isArray(names) || !names.every(name => typeof name === 'string')) throw Error('名单格式不正确')
  if (page.version !== current?.version) {
    input.value = ''
    input.classList.remove('highlight')
  }
  current = page
  navigate(page.path)
  document.querySelector('#version')!.textContent = 'v' + page.version
  document.querySelector('ul')!.replaceChildren(...names.map(name => {
    const item = document.createElement('li')
    const avatar = document.createElement('b')
    avatar.textContent = name.slice(0, 1)
    item.append(avatar, name)
    return item
  }))
  notice.textContent = typeof page.data?.message === 'string' && page.data.message
    ? page.data.message : page.path === '/' ? '从任一侧打开登记页' : '操作由宿主的 MarkdownBrowser 提交'
  app.emit('change', { path: page.path, version: page.version })
}

const size = new ResizeObserver(() => app.emit('resize', { height: Math.ceil(article.getBoundingClientRect().height) }))
app.on('init', ({ company }) => {
  document.querySelector('#company')!.textContent = String(company)
  size.observe(article)
})
app.on('sync', display)
app.on('open', ({ path }) => navigate(path))
app.on('back', () => navigate('/'))
app.on('refresh', () => { if (current) display(current) })
app.on('highlight', ({ ref }) => {
  if (ref !== null && ref !== 1) throw Error('未知控件')
  input.classList.toggle('highlight', ref === 1)
})
app.on('focus', ({ ref }) => {
  if (ref !== 1 || current?.path !== '/customers') throw Error('姓名控件不可用')
  input.focus()
})
app.on('destroy', () => {
  size.disconnect()
  article.inert = true
  notice.textContent = '已断开连接'
})

function intent(action: string, data = {}) {
  if (current) app.emit('action', { action, data, version: current.version })
}
open.onclick = () => intent('openCustomers')
document.querySelector<HTMLButtonElement>('#back')!.onclick = () => intent('back')
document.querySelector('form')!.onsubmit = event => {
  event.preventDefault()
  if (!input.value.trim()) {
    notice.textContent = '请输入姓名'
    app.emit('error', { message: '请输入姓名' })
    return
  }
  intent('register', { name: input.value })
}
app.ready()
