import { parseForms, parseLine, parseReferences, type PageRequest, type MarkdownField, type MarkdownLink } from './protocol.js'
import React, { useEffect, useId, useRef, useState } from 'react'
import { ArrowUp, Check, CircleHelp, CornerDownRight, Copy, Maximize2, Minimize2, SquareTerminal, Trash2, Bot, ChartNoAxesColumn, Timer, Activity, CircleCheck, X } from 'lucide-react'
import type { LabSnapshot } from './presentation.js'
import type { Snapshot } from './model.js'

export type Send = (cmd: string, source?: string) => void

export function Expand({ name, expanded, toggle }: { name: string; expanded: boolean; toggle: () => void }) {
  const title = (expanded ? '还原' : '展开') + name
  return <button className="icon" title={title} aria-label={title} onClick={toggle}>
    {expanded ? <Minimize2/> : <Maximize2/>}
  </button>
}

function RawMarkdown({ markdown, view }: { markdown: string; view?: string }) {
  const [expanded, setExpanded] = useState(false)
  const source = view && !expanded ? markdown.replace(' · view=' + view, ' · view=…') : markdown
  const definitions = source.search(/^\[\d+\]: action:/m)
  return <>
    <pre className="code md-source">{definitions < 0 ? source : <>
      {source.slice(0, definitions)}<span>{source.slice(definitions)}</span>
    </>}</pre>
    <div className="ai-foot">
      <span className="purple">只读</span>
      {view ? <>复制包含完整 view
        <button type="button" className="plain purple" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>{expanded ? '收起' : '展开'} view</button>
      </> : '服务端返回的 Markdown'}
    </div>
  </>
}

export function AgentView({ snapshot, send, hover, onHover, expand, notify, children }: {
  children: React.ReactNode
  snapshot: { markdown: string; tokens?: LabSnapshot['tokens'] }
  send: (request: PageRequest, source: string, version: number) => void
  hover?: number; onHover: (id?: number) => void; expand: React.ReactNode; notify: (s: string) => void
}) {
  const [copied, setCopied] = useState(false)
  const id = useId()
  const [tab, setTab] = useState(0)
  const raw = tab === 1
  const { markdown: content, view } = parseReferences(snapshot.markdown)
  const lines = content.split('\n')
  const version = Number(/^\/\S* · v(\d+)/m.exec(content)?.[1])
  const parsed = parseForms(content)
  const tokens = parsed.flat()
  const editable = tokens.filter((t): t is MarkdownField => t.kind === 'field' && !t.blocked)
  const [editing, edit] = useState<MarkdownField>()
  const fields = editable.filter(t => t.form === editing?.form)
  const submits = tokens.filter((t): t is MarkdownLink => t.kind === 'submit' && t.form === editing?.form)
  const editor = useRef<HTMLFormElement>(null)
  useEffect(() => { edit(undefined); onHover(undefined) }, [version, onHover])
  function perform(token: MarkdownField | MarkdownLink) {
    const first = editable.find(f => f.form === token.form)
    if (token.kind === 'field') {
      edit(token)
      const input = editor.current?.elements.namedItem(token.name)
      if (input instanceof HTMLElement) input.focus()
    } else if (token.kind === 'submit' && first) {
      const button = editor.current?.querySelector<HTMLButtonElement>('button[value="' + token.ref + '"]')
      if (button) editor.current?.requestSubmit(button)
      else edit(first)
    } else send(token.kind === 'submit' ? { action: token.ref, fields: {} } : 'click(' + token.ref + ')', 'AI 视图', version)
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(snapshot.markdown)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { notify('复制失败，请手动选择文本复制') }
  }
  function code(line: string, i: number) {
    if (!parsed[i].length) {
      if (/^#{1,6} /.test(line)) return <strong>{line}</strong>
      if (line.startsWith('/') || line.startsWith('ID ')) return <span className="muted">{line}</span>
      return line
    }
    const parts: React.ReactNode[] = []
    let from = 0
    for (const t of parsed[i]) {
      const ref = t.kind === 'field' ? undefined : t.ref
      const disabled = t.blocked && !(t.kind === 'submit' && !t.busy && editable.some(f => f.form === t.form))
      parts.push(line.slice(from, t.index),
        <button key={t.index} className="ref" data-linked={ref && hover === ref || undefined}
          disabled={disabled} title={t.label} aria-label={t.kind === 'field' ? t.name + ' ' + t.label : t.label}
          onMouseEnter={() => onHover(ref)} onMouseLeave={() => onHover()} onClick={() => perform(t)}>{t.text}</button>)
      from = t.index + t.text.length
    }
    return [...parts, line.slice(from)]
  }
  return <>
    <header><Bot className="purple"/>
      <div className="md-tabs" role="tablist" aria-label="Markdown 视图">
        {['AI 视图', '原始 MD'].map((label, i) => <button key={label} type="button" role="tab"
          id={id + '-tab-' + i} aria-controls={id + '-panel-' + i}
          aria-selected={tab === i} tabIndex={tab === i ? 0 : -1}
          onClick={() => setTab(i)}
          onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
            event.preventDefault()
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - tab
            setTab(next)
            document.getElementById(id + '-tab-' + next)?.focus()
          }}>{label}</button>)}
      </div>
      {children}
      <button className="icon" onClick={copy} title={copied ? '已复制' : '复制完整原始 MD'} aria-label="复制完整原始 MD">{copied ? <Check/> : <Copy/>}</button>
      {expand}
    </header>
    <div className="md-pane" role="tabpanel" id={id + '-panel-1'} aria-labelledby={id + '-tab-1'} hidden={!raw}>
      {raw && <RawMarkdown key={version} markdown={snapshot.markdown} view={view}/>}
    </div>
    <div className="md-pane" role="tabpanel" id={id + '-panel-0'} aria-labelledby={id + '-tab-0'} hidden={raw}>
      <div className="code markdown" key={lines[0]}>
        {lines.map((line, i) => <div key={i} data-line={i+1}><span>{code(line, i)}</span></div>)}
      </div>
      {editing ? <form ref={editor} key={version + ':' + editing.form} className="inline-fill" onSubmit={e => {
        e.preventDefault()
        const button = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
        const action = Number(button?.value) || undefined
        const data = new FormData(e.currentTarget)
        const entries = fields.filter(f => button?.value === 'search' ? f.type === 'search' :
          action || data.get(f.name) !== f.value)
        const values = Object.fromEntries(entries.map(f => {
          const value = data.get(f.name)
          return [f.name, value instanceof File && value.name ? value : typeof value === 'string' ? value : '']
        }))
        send({ action, fields: values }, 'AI 视图', version)
      }}>
        {fields.map(f => <label key={f.name}><span>{f.label} · {f.name}</span>
          {f.type === 'file' ? <input type="file" name={f.name} aria-label={f.label} required={f.required} accept={f.accept}/>
            : f.options ? <select name={f.name} aria-label={f.label} required={f.required} defaultValue={f.value} autoFocus={editing.name === f.name}>
            {(!f.value || (f.type !== 'select' && !f.required)) && <option value="">未设置</option>}
            {f.value && !f.options.includes(f.value) && <option value={f.value} disabled>{f.value}</option>}
            {f.options.map(o => <option key={o} value={o}>{o}</option>)}
          </select> : <input name={f.name} aria-label={f.label} required={f.required} defaultValue={f.value} autoFocus={editing.name === f.name}
            type={f.type === 'date' ? 'date' : ['integer','number'].includes(f.type) ? 'number' : 'text'}
            min={f.min} max={f.max} step={f.type === 'integer' ? 1 : 'any'} maxLength={f.maxLength ?? 40}/>}
        </label>)}
        <div className="actions">
          {submits.map(t => <button className="primary" key={t.ref} value={t.ref} disabled={t.busy}>{t.label}</button>)}
          {!submits.length && <button className="primary">应用</button>}
          {!editing.form && fields.some(f => f.type === 'search') && <button value="search" formNoValidate>搜索</button>}
          <button type="button" className="icon" aria-label="关闭" onClick={() => edit(undefined)}><X/></button>
        </div>
      </form> : <div className="ai-foot"><span className="purple">MD</span>
        点击字段编辑表单，点击链接执行操作
        {!!snapshot.tokens?.markdown && <span>{snapshot.tokens.markdown.toLocaleString()} tokens</span>}</div>}
    </div>
  </>
}

export function Console({ usage, snapshot, send, requestTask, clear, help, expand }: {
  usage: () => void; snapshot: LabSnapshot; send: Send; requestTask: (s: string) => void; clear: () => void; help: () => void; expand: React.ReactNode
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
  const links = parseReferences(snapshot.markdown).markdown.split('\n').flatMap(parseLine).filter((t): t is MarkdownLink => t.kind === 'click' && !t.blocked)
  const shortcuts = ['read()', ...links.slice(0, 2).map(t => 'click(' + t.ref + ')'), 'back()']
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
      {shortcuts.map(s => <button key={s} onClick={() => run(s)}>{s}</button>)}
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

export function Metrics({ snapshot, help }: { snapshot: Pick<Snapshot, 'stats' | 'tokens'>; help: () => void }) {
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
