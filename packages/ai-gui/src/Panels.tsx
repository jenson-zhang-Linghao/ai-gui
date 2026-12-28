import { controlHint, isAvailable, optionReason } from './components/availability.js'
import React, { useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, CircleHelp, CornerDownRight, Copy, Maximize2, Minimize2, SquareTerminal, Trash2, Bot, ChartNoAxesColumn, Timer, Activity, CircleCheck, X } from 'lucide-react'
import type { Control, Page, Snapshot } from './model.js'

export type Send = (cmd: string, source?: string) => void
import { controlAction, visibleControls } from './components/index.js'

export function Expand({ name, expanded, toggle }: { name: string; expanded: boolean; toggle: () => void }) {
  const title = (expanded ? '还原' : '展开') + name
  return <button className="icon" title={title} aria-label={title} onClick={toggle}>
    {expanded ? <Minimize2/> : <Maximize2/>}
  </button>
}

export function AgentView({ snapshot, send, hover, onHover, expand, notify, children }: {
  children: React.ReactNode
  snapshot: Snapshot; send: Send
  hover?: number; onHover: (id?: number) => void; expand: React.ReactNode; notify: (s: string) => void
}) {
  const [copied, setCopied] = useState(false)
  const [field, setField] = useState<Control>()
  const { page, version } = snapshot
  const content = snapshot.markdown
  const controls = visibleControls(page)
  const options = field?.field?.type === 'enum' ? field.field.options : field?.options
  useEffect(() => { setField(undefined); onHover(undefined) }, [version, onHover])
  async function copy() {
    try {
      await navigator.clipboard.writeText(content)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { notify('复制失败，请手动选择文本复制') }
  }
  function code(line: string) {
    if (!/\[\d+\]/.test(line)) {
      if (/^#{1,6} /.test(line)) return <strong>{line}</strong>
      if (line.startsWith('/') || line.startsWith('ID ')) return <span className="muted">{line}</span>
    }
    return line.split(/(\[\d+\])/g).map((s, i) => {
      if (!(i % 2)) return s
      const c = controls.find(c => c.ref === Number(s.slice(1, -1)))
      if (!c) return s
      return <button key={i} className="ref" data-linked={hover === c.ref || undefined}
        disabled={!isAvailable(c)} title={controlHint(c) ?? c.label} aria-label={s + c.label} onMouseEnter={() => onHover(c.ref)} onMouseLeave={() => onHover()}
        onClick={() => controlAction(c) === 'click' ? send('click(' + c.ref + ')', 'AI 视图') : setField(c)}>{s}</button>
    })
  }
  return <>
    <header><Bot className="purple"/><h2>AI 视图</h2>
      {children}
      <button className="icon" onClick={copy} title={copied ? '已复制' : '复制内容'} aria-label="复制内容">{copied ? <Check/> : <Copy/>}</button>
      {expand}
    </header>
    <div className="code markdown" key={page.path + page.kind + page.title}>
      {content.split('\n').map((line, i) => <div key={i} data-line={i+1}><span>{code(line)}</span></div>)}
    </div>
    {field ? <form className="inline-fill" onSubmit={e => {
      e.preventDefault()
      const value = new FormData(e.currentTarget).get('value')
      if (typeof value !== 'string' || optionReason(field, value)) return notify('请先选择可用的选项')
      send('fill(' + field.ref + ', ' + JSON.stringify(value) + ')', 'AI 视图')
      setField(undefined)
    }}>
      <label>[{field.ref}] {field.label}</label>
      {options ? <select autoFocus name="value" aria-label={field.label} defaultValue={field.value}>
        {field.field?.type === 'enum' && (!field.field.required || !field.value) &&
          <option value="" disabled={field.field.required}>未设置</option>}
        {options.map(o => <option key={o} value={o} disabled={!!optionReason(field, o)} title={optionReason(field, o)}>{o}</option>)}
      </select> : <input name="value" type={field.type === 'quantity' ? 'number' : 'text'} min={field.min} max={field.max} aria-label={field.label} autoFocus defaultValue={field.value} required={field.field?.required}
        placeholder={field.field?.type === 'date' ? 'YYYY-MM-DD' : undefined}
        maxLength={field.field?.type === 'text' ? field.field.maxLength : 40}/>}
      <button className="primary">填写</button><button type="button" className="icon" aria-label="关闭" onClick={() => setField(undefined)}><X/></button>
    </form> : <div className="ai-foot"><span className="purple">MD</span>
      点击可用的 [编号] 操作
      {snapshot.tokens.markdown > 0 && <span>{snapshot.tokens.markdown.toLocaleString()} tokens</span>}</div>}
  </>
}

function shortcuts(page: Page) {
  if (page.kind === 'menu') return ['read()', ...page.navigation.filter(isAvailable).slice(0, 2).map(c => 'click(' + c.ref + ')')]
  if (page.kind === 'tree') return ['read()', 'back()']
  if (page.kind === 'list') {
    const profile = page.rows[0]?.cells.find(cell => typeof cell !== 'string' && cell.kind === 'profile')
    const order = page.rows[0]
    const sample = profile && typeof profile !== 'string' && profile.kind === 'profile' ? profile.name : order ? '#' + order.id : ''
    return ['read()', ...page.toolbar.filter(isAvailable).filter(c => c.type === 'text' || controlAction(c) === 'click').map(c => c.type === 'text'
      ? 'fill(' + c.ref + ', ' + JSON.stringify(sample) + ')' : 'click(' + c.ref + ')')]
  }
  return ['read()', ...isAvailable(page.submit) ? ['click(' + page.submit.ref + ')'] : [],
    ...isAvailable(page.cancel) ? ['back()'] : []]
}

export function Console({ usage, snapshot, send, requestTask, clear, help, expand }: {
  usage: () => void; snapshot: Snapshot; send: Send; requestTask: (s: string) => void; clear: () => void; help: () => void; expand: React.ReactNode
}) {
  const [cmd, setCmd] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const history = useRef<string[]>([])
  const cursor = useRef(0)
  const logs = useRef<HTMLDivElement>(null)
  const lastId = snapshot.entries.at(-1)?.id
  useEffect(() => {
    if (logs.current) logs.current.scrollTop = logs.current.scrollHeight
  }, [lastId])
  function run(command: string) {
    if (!command.trim()) return
    history.current.push(command)
    cursor.current = history.current.length
    if (/^\s*[a-zA-Z_]+\s*\(/.test(command)) send(command)
    else requestTask(command)
    setCmd('')
  }
  return <>
    <header><SquareTerminal/><h2>{snapshot.agent?.runtime ?? 'Agent'} 控制台</h2>
      {!!snapshot.agent?.rounds.length && <button className="plain usage-link" onClick={usage}>调用明细</button>}
      <button className="icon" title="清空记录与统计" aria-label="清空记录与统计" disabled={snapshot.agent?.running} onClick={clear}><Trash2/></button>{expand}
    </header>
    <div ref={logs} className="logs" role="log">
      {snapshot.entries.map(e => e.note ? <div key={e.id} className={'entry note ' + (e.ok ? '' : 'error')}>
        <strong>{e.command}</strong><p>{e.message}</p>
      </div> : <div key={e.id} className={'entry ' + (e.ok ? '' : 'error')} title={e.source + ' · ' + e.ms.toFixed(2) + ' ms'}>
        <div className="cmd"><b>›</b><code>{e.command.split(/("(?:[^"\\]|\\.)*")/g).map((v,i) => i%2 ? <em key={i}>{v}</em> : v)}</code>
          <time>{new Date(e.time).toLocaleTimeString('zh-CN',{hour12:false})}</time></div>
        <div className="output"><CornerDownRight size={14}/>{e.message}</div>
      </div>)}
      {snapshot.agent?.running && <div className="thinking"><i/>{snapshot.agent.runtime} 正在处理任务 · 第 {snapshot.agent.calls + 1} 次调用</div>}
      {snapshot.agent && !snapshot.agent.ready && <div className="output">尚未配置模型，可切换到脚本回放</div>}
      {!lastId && <div className="output">暂无记录，输入 read() 读取页面</div>}
    </div>
    <div className="quick"><div>快捷指令<button className="icon" aria-label="指令帮助" onClick={help}><CircleHelp/></button></div>
      {shortcuts(snapshot.page).map(s => <button key={s} onClick={() => run(s)}>{s}</button>)}
    </div>
    <form className="command" onSubmit={e => { e.preventDefault(); run(cmd) }}>
      <b>›</b>
      <input ref={input} placeholder="输入指令或自然语言任务" aria-label="控制台指令" spellCheck={false} maxLength={256}
        value={cmd} onChange={e => setCmd(e.target.value)} onKeyDown={e => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          cursor.current = Math.max(0, Math.min(history.current.length, cursor.current + (e.key === 'ArrowUp' ? -1 : 1)))
          setCmd(history.current[cursor.current] ?? '')
        }}/>
      <button className="primary" aria-label="执行指令" disabled={!cmd.trim()}><ArrowUp size={17}/></button>
    </form>
  </>
}

export function Metrics({ snapshot, help }: { snapshot: Snapshot; help: () => void }) {
  const { stats, tokens } = snapshot
  const ratio = tokens.html ? tokens.markdown / tokens.html : 0
  const max = Math.max(tokens.markdown, tokens.html)
  return <section className="metrics">
    {tokens.html > 0 && <div className="compare">
      <div className="metric-title"><ChartNoAxesColumn size={19}/>Token 对比<button className="icon" aria-label="查看统计口径" onClick={help}><CircleHelp/></button></div>
      <div className="bars">{(['html','markdown'] as const).map(f =>
        <div key={f}><span>{f === 'html' ? 'HTML' : 'Markdown'}</span>
          <div><i style={{width: tokens[f]/max*100 + '%'}}/></div>
          <b>{tokens[f].toLocaleString()}</b></div>)}</div>
      <span className={'savings' + (ratio > 1 ? ' more' : '')}>{ratio <= 1 ? '节省' : '增加'} {Math.abs(100 - ratio * 100).toFixed(1)}%</span>
    </div>}
    <div className="stat"><span><Activity/>操作次数</span><b>{stats.total}<small>次</small></b></div>
    <div className="stat"><span><CircleCheck/>成功率</span><b>{stats.total ? +(stats.success * 100 / stats.total).toFixed(1) + '%' : '—'}</b></div>
    <div className="stat"><span><Timer/>平均耗时</span><b>{stats.total ? (stats.ms / stats.total).toFixed(1) : '—'}<small>ms</small></b></div>
  </section>
}
