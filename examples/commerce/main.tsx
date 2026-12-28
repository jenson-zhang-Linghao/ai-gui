import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, BookOpen, CodeXml, ChevronDown, Monitor, Play, RotateCcw, Square, X } from 'lucide-react'
import { AgentPrompt, AgentUsage } from '../shared/agent-ui'
import { Human, pageIcons } from './theme'
import menuSource from './pages/menu.page.ts?raw'
import userSource from './pages/users.page.ts?raw'
import orderSource from './pages/orders.page.ts?raw'
import customerSource from './pages/customers.page.ts?raw'
import statsSource from './pages/stats.page.ts?raw'
import { paths, routes, manifest } from './routes'
import { AgentView, Console, Expand, Metrics } from 'ai-gui/devtools'
import { FrameView, post, useGuiSession } from 'ai-gui/react'
import './style.css'
import { controlHint, type Page, type Snapshot } from 'ai-gui'
import { defaultRender, type RenderMode } from '../../ai-gui.config'


const templates = import.meta.glob<string>('./pages/*.ai.mdx', { query: '?raw', eager: true, import: 'default' })

const menuTask = '目前有多少笔待付款订单？请列出各笔单号、客户和金额，并核对合计。'
const examples = [
  '给张三创建订单：2 个无线鼠标、1 个机械键盘，选满600减80，门店自提，不付款',
  '给李四新建一笔蓝牙耳机订单，核对金额后停在确认页',
  '查张三的角色和所有订单，列出单号、状态和金额',
  '从客户管理查询张三的等级和城市，进入他的订单列表，列出所有单号、状态和金额，核对有效订单总额',
  '在经营统计中查看待付款的订单总金额，然后进入对应订单列表，列出订单号、客户和各笔金额并核对合计',
  '新增客户周小雨，城市杭州，等级银卡，保存后为她开单，买 1 个电脑支架，门店自提，停在核对页',
  '请把经营统计的分组切换到按客户，查看张三的已收款和应付金额，再进入张三的订单列表，列出每笔订单的单号、状态和金额，核对应付与已收款。',
  '查订单 #1003 的用户，去用户管理核对账号状态',
  '给张三的待发货订单发货，并确认新状态',
  '帮我筛选已禁用的用户，列出他们的姓名和 ID',
  '查找张三，禁用他的账号，并核对结果',
  '新增用户周小雨，角色为编辑员',
  '把李四的角色改为管理员，保存并核对',
]

function defaultTask(path: string) {
  if (path === '/') return menuTask
  if (path.startsWith('/orders')) return examples[0]
  if (path === '/customers') return examples[3]
  if (path === '/stats') return examples[4]
  return examples[2]
}

function Modal({ kind, snapshot, close, reset }: { kind: string; snapshot: Snapshot; close: () => void; reset: () => void }) {
  const path = snapshot.page.path.split('/')[1] || 'menu'
  const template = (snapshot.page.path.slice(1).replaceAll('/', '-') || 'menu') + '.ai.mdx'
  const source = path === 'menu' ? menuSource : path === 'orders' ? orderSource : path === 'customers' ? customerSource : path === 'stats' ? statsSource : userSource
  const agent = snapshot.agent
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog className={kind === 'source' || kind === 'template' ? 'source-view' : undefined} ref={dialog} onCancel={close} onClick={e => { if (e.target === dialog.current) close() }}>
    <article>
      <button className="icon close" onClick={close} aria-label="关闭"><X/></button>
      {kind === 'template' ? <>
        <h2>AI 模板 <code>{template}</code></h2>
        <p>浏览器和服务端共用这份模板。模型读取渲染后的 Markdown。</p>
        <pre tabIndex={0}><code>{templates['./pages/' + template]}</code></pre>
      </> : kind === 'source' ? <>
        <h2>页面逻辑 <code>{path}.page.ts</code></h2>
        <p>这份 TypeScript 同时控制人类页面和 Markdown。源码仅供查看，不会发给模型。</p>
        <pre tabIndex={0}><code>{source}</code></pre>
      </> : kind === 'usage' ? <>
        <AgentUsage agent={agent}/>
      </> : kind === 'help' ? <>
        <h2>使用指南</h2>
        <p>在顶部输入任务，或在控制台直接输入自然语言。Pi Agent 使用 DeepSeek 阅读 Markdown、调用工具并报告结果。确认页自动停批，模型核对后可另行提交。控制台显示该任务的实际调用次数、总 Token 和耗时。</p>
        <p>任务、操作历史和页面数据会发送到 DeepSeek 官方接口，按账号用量计费，请仅使用模拟数据。选择「脚本回放」可离线演示。手动操作会停止正在执行的 AI 任务，已完成的变更会保留。</p>
        <p>订单支持多个商品。打开「选择商品」，勾选或调整数量后确认。弹窗中的修改先暂存，取消只退出当前层。选择配送时请用虚构信息，付款和发货仅修改演示数据。</p>
        <h3>控制台指令</h3>
        <dl>
          <dt>open("/")</dt><dd>返回功能菜单，查看全部页面与可用功能</dd>
          <dt>open("/users")</dt><dd>打开用户列表。点击行内「订单」查该用户的订单</dd>
          <dt>open("/orders")</dt><dd>打开订单列表。点击姓名查看对应用户</dd>
          <dt>open("/orders/new")</dt><dd>直接新增订单，逐层选择商品、客户、配送和优惠券</dd>
          <dt>open("/customers")</dt><dd>编辑客户档案，查看订单或为客户开单</dd>
          <dt>open("/stats")</dt><dd>按状态或客户汇总，点击查订单查看明细</dd>
          <dt>read()</dt><dd>读取当前页面与可用操作</dd>
          <dt>fill(1, "张三")</dt><dd>按编号填写或选择，立即生效</dd>
          <dt>click(5)</dt><dd>点击当前页面的 5 号按钮</dd>
          <dt>back()</dt><dd>退出弹窗或返回之前的页面并保留筛选条件</dd>
        </dl>
        <h3>外部 Agent 接入</h3>
        <p>先看 <a href="/ai/menu" target="_blank" rel="noreferrer">功能菜单</a> 或读取当前 <a href="/ai/page" target="_blank" rel="noreferrer">Markdown</a>，将最新版本号与指令通过 POST 发送给 <code>/ai/action</code>。页面变化后旧版本会失效。接口示例见 README。</p>
        <h3>统计口径</h3>
        <p>以 o200k_base 对当前人类视图内容的静态 HTML 和 AI 视图原文分词，含 HTML 中的图标，不含样式、脚本及实验台外框。节省比例仅指页面文本。</p>
        <p>统计包含初始化、外部读取及手动操作。耗时为服务端执行和生成视图的平均时间，不含网络与模型推理。清空记录可重新计数。</p>
      </> : <>
        <h2>重置演示环境？</h2>
        <p>将恢复初始的 24 位用户和 18 笔模拟订单，并清除所有操作记录和统计。此操作会影响当前服务下的所有窗口。</p>
        <div className="actions"><button onClick={close}>取消</button><button className="primary" onClick={reset}>确认重置</button></div>
      </>}
    </article>
  </dialog>
}

function App() {
  const [modal, setModal] = useState('')
  const [expanded, setExpanded] = useState('')
  const [hover, onHover] = useState<number>()
  const [demo, setDemo] = useState('toggle')
  const [running, setRunning] = useState(false)
  const [scriptMode, setScriptMode] = useState(false)
  const [task, setTask] = useState(defaultTask(window.location.pathname))
  const [toast, setToast] = useState('')
  const [layout, setLayout] = useState<'iframe' | 'single'>(() =>
    new URLSearchParams(window.location.search).get('view') === 'single' ? 'single' : 'iframe')
  const [renderMode, setRenderMode] = useState<RenderMode>(() => {
    const mode = new URLSearchParams(window.location.search).get('render')
    return mode === 'client' || mode === 'server' ? mode : defaultRender
  })
  const timeout = useRef<number>(0)
  const playback = useRef(0)

  function notify(message: string) {
    setToast(message)
    clearTimeout(timeout.current)
    timeout.current = window.setTimeout(() => setToast(''), 2800)
  }
  const { snapshot, connected, clientId, dispatch, idle } = useGuiSession(manifest, renderMode, notify)
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog')) setExpanded('') }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])

  if (!snapshot) return <div className="loading">正在连接本地实验台…</div>
  const { page, agent } = snapshot
  const busy = !!agent?.running
  const aiMode = busy || (!scriptMode && !running)
  const label = agent?.model === 'deepseek-flash' ? 'DeepSeek V4.1 Flash' : agent?.model || 'DeepSeek'

  function stop() {
    playback.current++
    setRunning(false)
  }

  async function requestTask(text: string) {
    if (!connected) return notify('请等待本地服务重新连接')
    if (running || busy) return notify('请先停止当前任务')
    if (!text.trim()) return
    setTask(text)
    setScriptMode(false)
    try {
      await post('task', { task: text, version: snapshot!.version, client: clientId.current })
    } catch (e) { notify((e as Error).message) }
  }

  async function stopTask() {
    try { await post('stop') } catch { notify('停止失败，请检查连接') }
  }

  async function send(command: string, source = '控制台') {
    if (!connected || !snapshot) return notify('连接中断，正在重新连接')
    if (running) stop()
    try {
      const result = await dispatch(command, source)
      if (source !== '控制台' && result.message.startsWith('已新增')) notify(result.message)
    } catch (error) {
      notify((error as Error).message)
    }
  }

  function changeLayout(value: 'iframe' | 'single') {
    const url = new URL(window.location.href)
    url.searchParams.set('view', value)
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
    setLayout(value)
  }

  async function runDemo() {
    if (running) return stop()
    const id = ++playback.current
    setRunning(true)
    try {
      let version = snapshot!.version
      const step = async (command: string) => {
        if (id !== playback.current) throw Error('已停止')
        const result = await post('ui-action', { version, command, source: '示例' })
        version = result.version
        await new Promise(resolve => setTimeout(resolve, 730))
        return result.page
      }
      const first = await step('open("/users")')
      if (first.kind !== 'list') return
      if (demo === 'orders') {
        const target = first.rows.find(r => r.id === 101)
        const link = target?.actions.find(c => c.label === '订单')
        if (!link) throw Error('当前页未找到用户 101')
        await step('click(' + link.ref + ')')
      } else if (demo === 'toggle') {
        const list = await step('fill(' + first.toolbar[0].ref + ', "101")')
        if (list.kind !== 'list') return
        const target = list.rows.find(u => u.id === 101)
        if (!target) throw Error('未找到用户 101')
        const confirm = await step('click(' + target.actions[1].ref + ')')
        if (confirm.kind !== 'confirm' || confirm.target !== 101) throw Error('确认对象已变化')
        await step('click(' + confirm.submit.ref + ')')
        await step('back()')
      } else if (demo === 'filter') {
        await step('fill(' + first.toolbar[1].ref + ', "禁用")')
      } else {
        if (first.next) await step('click(' + first.next.ref + ')')
      }
      await step('read()')
      if (playback.current === id) notify('示例执行完成')
    } catch (e) {
      if (playback.current === id) notify((e as Error).message)
    } finally { if (playback.current === id) stop() }
  }

  async function manage(path: 'reset' | 'clear') {
    stop()
    setModal('')
    try {
      await idle()
      await post(path)
      notify(path === 'reset' ? '演示环境已重置' : '记录与统计已清空')
    } catch { notify('请求失败，请检查本地服务') }
  }
  function expand(name: string) {
    return <Expand name={name} expanded={expanded === name} toggle={() => setExpanded(expanded ? '' : name)}/>
  }
  const help = () => setModal('help')
  const firstUser = page.path === '/users' && page.kind === 'list' ? page.rows.find(u => u.id === 101) : undefined
  const profile = firstUser?.cells[0]
  const target = firstUser && profile && typeof profile !== 'string' && profile.kind === 'profile'
    ? firstUser.actions[1].label + '用户「' + profile.name + '」' : '切换用户 101 的状态'
  return <>
    <nav><div className="wrap">
      <img src="/mark.svg" alt="" width="34"/><strong>AI-GUI</strong><span className="brand-label">交互实验台</span>
      <div className="page-nav">
        {paths.map(path => {
          const Icon = pageIcons[path]
          const active = page.path === path
          const link = page.kind === 'menu' ? page.navigation.find(c => c.path === path)
            : page.navigation?.find(c => c.label === routes[path]) ?? (page.kind === 'list' ? page.toolbar.find(c => c.label === routes[path]) : undefined)
          const hint = link && controlHint(link)
          return <button key={path} aria-current={active ? 'page' : undefined}
            disabled={!connected || busy || running || !page.navigation || !!hint || (active && page.kind !== 'list')}
            title={!page.navigation ? '请先退出当前表单或弹窗' : hint}
            data-linked={link && hover === link.ref || undefined}
            onMouseEnter={() => onHover(link?.ref)} onMouseLeave={() => onHover(undefined)}
            onClick={() => {
              if (task === defaultTask(page.path)) setTask(defaultTask(path))
              send(link ? 'click(' + link.ref + ')' : 'open("' + path + '")', '人类')
            }}>
            <Icon size={16}/>{routes[path]}
          </button>
        })}
      </div>
      <span className={'sync' + (connected ? '' : ' offline')}>{connected ? '实时同步' : '重新连接中'}</span>
      <button className="plain guide" onClick={help}><BookOpen size={16}/>使用指南</button>
      <button className="reset" onClick={() => setModal('reset')}><RotateCcw size={15}/>重置环境</button>
    </div></nav>
    <main className="wrap">
      <div className="toolbar">
        {page.kind === 'list' && page.previousTitle && <button className="icon go-back"
          aria-label={'返回' + page.previousTitle} title={'返回' + page.previousTitle} onClick={() => send('back()', '人类')}><ArrowLeft/></button>}
        <h1>{page.pageTitle}</h1><code>{page.path}</code>
        <div className="demo">
          <div className="select mode">
            <select aria-label="任务模式" value={aiMode ? 'model' : 'script'} disabled={busy || running}
              onChange={e => setScriptMode(e.target.value === 'script')}>
              <option value="model">{label}</option>
              <option value="script">脚本回放</option>
            </select><ChevronDown size={15}/>
          </div>
          {aiMode ? <AgentPrompt task={task} setTask={setTask} examples={[menuTask, ...examples]}
            placeholder="输入任务，例如：把张三的角色改成编辑员" busy={busy} connected={connected}
            requestTask={requestTask} stop={stopTask}/> : <>
          <div className="select"><select aria-label="选择示例任务" value={demo} disabled={running} onChange={e => setDemo(e.target.value)}>
            <option value="toggle">{running && demo === 'toggle' ? '切换用户 101 的状态' : target}</option>
            <option value="orders">跨页查询用户 101 的订单</option>
            <option value="filter">筛选已禁用用户</option>
            <option value="next">查看第二页用户</option>
          </select><ChevronDown size={15}/></div>
          <button className="primary" onClick={runDemo} disabled={!connected || (!running && !page.navigation)}>
            {running ? <Square size={13} fill="currentColor"/> : <Play size={14} fill="currentColor"/>}{running ? '停止示例' : '运行示例'}</button>
          </>}
        </div>
      </div>
      <div className={'workspace' + (expanded ? ' expanded' : '')}>
        <section className="panel human" hidden={!!expanded && expanded !== '人类视图'}>
          <header><Monitor className="blue"/><h2>人类视图</h2>
            <div className="select layout-select">
              <select aria-label="页面布局" value={layout} onChange={e => changeLayout(e.target.value === 'single' ? 'single' : 'iframe')}>
                <option value="iframe">iframe 模式</option>
                <option value="single">单页面模式</option>
              </select><ChevronDown size={13}/>
            </div>
            <button className="source-link" onClick={() => setModal('source')}><CodeXml size={15}/>页面逻辑</button>{expand('人类视图')}</header>
          {layout === 'iframe' && page.kind !== 'menu'
            ? <iframe className="business-iframe" title={page.pageTitle} src="/frame-view"/>
            : <Human key={page.path} page={page} send={command => send(command, '人类')} hover={hover} onHover={onHover}/>}
        </section>
        <section className="panel ai" hidden={!!expanded && expanded !== 'AI 视图'}>
          <AgentView snapshot={snapshot} send={send} hover={hover}
            onHover={onHover} expand={expand('AI 视图')} notify={notify}>
            <div className="select layout-select">
              <select aria-label="MDX 渲染位置" value={renderMode} disabled={busy || running} onChange={e => {
                const mode = e.target.value === 'client' ? 'client' : 'server'
                if (mode === renderMode) return
                const url = new URL(window.location.href)
                url.searchParams.set('render', mode)
                window.history.replaceState(null, '', url)
                setRenderMode(mode)
              }}>
                <option value="server">服务端</option>
                <option value="client">客户端</option>
              </select><ChevronDown size={13}/>
            </div>
            <button className="source-link" onClick={() => setModal('template')}>MDX 模板</button>
          </AgentView>
        </section>
        <section className="panel terminal" hidden={!!expanded && expanded !== '控制台'}>
          <Console usage={() => setModal('usage')} snapshot={snapshot} send={send} requestTask={requestTask} clear={() => manage('clear')} help={help} expand={expand('控制台')}/>
        </section>
      </div>
      <Metrics snapshot={snapshot} help={help}/>
    </main>
    {modal && <Modal kind={modal} snapshot={snapshot} close={() => setModal('')} reset={() => manage('reset')}/>}
    {toast && <div className="toast" role="status">{toast}</div>}
  </>
}

createRoot(document.getElementById('root')!).render(window.location.pathname === '/frame-view' ? <FrameView Human={Human}/> : <App/>)
