import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { MarkdownBrowser } from '@linghao-ai/markdown-browser'
import { connectMarkdownBrowser, createAppBridge, createHostBridge, type BridgeMessage } from '@linghao-ai/mdui/bridge'
import { createModuleMiddleware } from '@linghao-ai/mdui/server'
import inventory from '../examples/inventory/src/mdui'
import { client } from './http'

const platform = 'https://platform.example'
const crm = 'https://crm.example'
const tick = () => new Promise<void>(resolve => setImmediate(resolve))

// Only expose Window.postMessage and event listeners. No shared document, cookies or storage.
class Endpoint extends EventTarget {
  parent?: Endpoint
  sender!: Endpoint
  messages: BridgeMessage[] = []
  constructor(readonly origin: string) { super() }
  postMessage(data: BridgeMessage, targetOrigin: string) {
    assert.equal(targetOrigin, this.origin)
    const copy = structuredClone(data)
    this.messages.push(copy)
    queueMicrotask(() => this.deliver(copy))
  }
  deliver(data: unknown, origin = this.sender.origin, source = this.sender) {
    this.dispatchEvent(Object.assign(new Event('message'), { data, origin, source }))
  }
}
function inWindow<T>(endpoint: Endpoint, build: () => T) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { value: endpoint, configurable: true })
  try { return build() }
  finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
}

function pair(t: TestContext, timeoutMs = 500) {
  const parent = new Endpoint(platform), child = new Endpoint(crm)
  child.parent = child.sender = parent
  parent.sender = child
  const iframe = { contentWindow: child } as unknown as HTMLIFrameElement
  const host = inWindow(parent, () => createHostBridge({ iframe, appCode: 'crm', origin: crm, timeoutMs }))
  const app = inWindow(child, () => createAppBridge({ appCode: 'crm', origin: platform }))
  t.after(() => { host.destroy(); app.destroy() })
  return { parent, child, host, app, iframe }
}

test('握手支持两种加载顺序，命令关联回执、异步返回值、业务错误和退订', async t => {
  const { host, app } = pair(t)
  const waiting = host.ready()
  await tick()
  app.on('init', context => context.company)
  app.on('open', async ({ path }) => { await tick(); return path })
  app.on('back', () => { throw Error('无法返回') })
  app.on('focus', ({ ref }) => ref)
  const stop = app.on('refresh', () => 'updated')
  app.ready()
  await waiting
  assert.equal(await host.init({ company: '星河' }), '星河')
  assert.deepEqual(await Promise.all([host.open('/orders'), host.focus(5)]), ['/orders', 5])
  await assert.rejects(host.back(), /无法返回/)
  assert.equal(await host.refresh(), 'updated')
  stop()
  await assert.rejects(host.refresh(), /未注册/)
  const late = pair(t)
  late.app.ready()
  await tick()
  await late.host.ready()
  const sizes: number[] = []
  const off = late.host.on('resize', ({ height }) => sizes.push(height))
  late.app.emit('resize', { height: 345 })
  await tick()
  off()
  late.app.emit('resize', { height: 400 })
  await tick()
  assert.deepEqual(sizes, [345])
})

test('拒绝通配源、错误窗口、伪造来源、错误协议、错误会话和无效载荷', async t => {
  const { parent, child, host, app, iframe } = pair(t)
  for (const origin of ['*', 'null', 'file:///etc', 'https://a.com/page', 'https://user@a.com'])
    assert.throws(() => inWindow(parent, () => createHostBridge({ iframe, origin, appCode: 'crm' })))
  app.ready()
  await host.ready()
  const seen: string[] = []
  host.on('action', event => seen.push(event.action))
  app.emit('action', { version: 1, action: 'save' })
  await tick()
  const sample = { ...parent.messages.at(-1)!, requestId: 'new' }
  parent.deliver(sample, 'https://other.example')
  parent.deliver(sample, crm, new Endpoint(crm))
  for (const patch of [{ protocol: 'other' }, { version: '2' }, { appCode: 'other' }, { requestId: '' },
    { sessionId: 'old' }, { type: 'mdui:constructor' }, { payload: { action: 'x', version: 0 } },
    { payload: { version: 1, action: 'x', data: new Map() } }]) parent.deliver({ ...sample, ...patch })
  parent.deliver(parent.messages.at(-1))
  assert.deepEqual(seen, ['save'])
  let focused = 0
  app.on('focus', () => { focused++ })
  const command = { ...sample, type: 'mdui:focus', payload: { ref: 2 } }
  child.deliver(command, crm)
  child.deliver(command, platform, new Endpoint(platform))
  assert.equal(focused, 0)
  await assert.rejects(host.focus(-1), /无效/)
  await assert.rejects(host.open('//other'), /无效/)
  await assert.rejects(host.init({ value: 'x'.repeat(65536) }), /无效/)
  assert.throws(() => app.emit('resize', { height: -2 }), /无效/)
})

test('重复命令只执行一次，超时、重载、销毁均释放在途请求', async t => {
  const { host, app, child, parent } = pair(t, 60)
  await assert.rejects(host.ready(), /超时/)
  app.ready()
  await host.ready()
  let calls = 0
  app.on('highlight', async () => { calls++; await tick(); return 'ok' })
  const result = host.highlight(1)
  const command = child.messages.at(-1)!
  child.deliver(command)
  assert.equal(await result, 'ok')
  child.deliver(command)
  await tick()
  assert.equal(calls, 1)
  app.on('back', () => new Promise(() => {}))
  await assert.rejects(host.back(), /超时/)
  const pending = host.back()
  // A new document has a new random session, even if the WindowProxy is the same.
  const reloaded = inWindow(child, () => createAppBridge({ appCode: 'crm', origin: platform }))
  reloaded.ready()
  await assert.rejects(pending, /重新加载/)
  let events = 0
  host.on('navigate', () => { events++ })
  parent.deliver({ ...command, type: 'mdui:navigate', payload: { version: 2, path: '/' } })
  assert.equal(events, 0)
  let destroyed = 0
  reloaded.on('destroy', () => { destroyed++ })
  const action = host.refresh()
  host.destroy()
  host.destroy()
  await assert.rejects(action, /销毁/)
  await assert.rejects(host.ready(), /销毁/)
  await tick()
  assert.equal(destroyed, 1)
  assert.throws(() => reloaded.emit('error', { message: '已关闭' }), /销毁/)
})

test('MarkdownBrowser 通过 page/action 执行，丢弃重复和过期操作，界面失败不重试写入', async t => {
  const { host, app } = pair(t)
  const request = client(createModuleMiddleware(inventory))
  const paths: string[] = [], errors: string[] = [], versions: number[] = []
  const browser = new MarkdownBrowser({
    url: 'http://localhost',
    fetch: async (input, init) => {
      const path = new URL(String(input)).pathname
      paths.push(path)
      return request(path, init?.body ? JSON.parse(String(init.body)) : undefined)
    },
  })
  app.on('sync', page => {
    versions.push(page.version)
    assert.deepEqual(Object.keys(page).sort(), ['path', 'title', 'version'])
    if (page.version === 3) throw Error('显示失败')
  })
  app.ready()
  const session = connectMarkdownBrowser(host, browser, {
    actions: { take: current => current.click(1) },
    onError: error => errors.push(error.message),
  })
  await session.run(current => current.open('/stock'))
  app.emit('action', { action: 'constructor', version: 2 })
  app.emit('action', { action: 'take', version: 2 })
  app.emit('action', { action: 'take', version: 2 })
  await tick()
  await session.sync()
  assert.deepEqual(paths, ['/mdui/page', '/mdui/action', '/mdui/action'])
  assert.match(browser.markdown, /剩余 11 件/)
  assert.deepEqual(versions, [2, 3, 3])
  assert.deepEqual(errors, ['未授权的 iframe 操作 constructor', '显示失败', 'iframe 页面已过期，请重新同步', '显示失败'])
  session.dispose()
  await assert.rejects(session.run(b => b.read()), /断开/)
})
