import type { PageRequest } from './protocol.js'
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type ClientOptions, createPageActions, observeView } from './browser-session.js'
import type { PageView } from './presentation.js'

function control(node: EventTarget | null) {
  return node instanceof Element ? node.closest<HTMLElement>('[data-ref]') : null
}

// Replace only the server-owned subtree. Preserve the caret and scroll on live edits.
function install(root: HTMLElement, html: string) {
  const active = document.activeElement
  const ref = root.contains(active) && control(active)?.dataset.ref
  const selection = active instanceof HTMLInputElement ? [active.selectionStart, active.selectionEnd] : null
  const screen = root.querySelector('form')?.dataset.screen
  const scrolling = '.dialog-body:not([inert] *), .gui-tree:not([inert] *), .data-list:not([inert] *)'
  const scroll = root.querySelector(scrolling)
  const top = scroll?.scrollTop
  root.innerHTML = html
  const dialog = root.querySelector<HTMLElement>('[role="dialog"]:not([inert] *)')
  if (screen !== root.querySelector('form')?.dataset.screen) {
    dialog?.focus({ preventScroll: true })
    return
  }
  const container = root.querySelector(scrolling)
  if (top && container) container.scrollTop = top
  const field = ref && root.querySelector<HTMLElement>('[data-ref="' + ref + '"]:not([inert] *)')
  const next = field && (field.matches('button') ? field : field.querySelector<HTMLElement>('input,select,button'))
  if (next && next.tagName === active?.tagName) {
    next.focus({ preventScroll: true })
    if (next instanceof HTMLInputElement && selection && selection[0] !== null)
      next.setSelectionRange(selection[0], selection[1])
  } else if (ref) dialog?.focus({ preventScroll: true })
}

type Props = {
  view: PageView
  send: (command: PageRequest, source: string, version: number) => Promise<void>
  hover?: number
  onHover?: (ref?: number) => void
}

function ViewMarkup({ view, send, hover, onHover }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [pending, setPending] = useState(0)
  const [composing, setComposing] = useState(false)
  const displayed = useRef<PageView | undefined>(undefined)
  useLayoutEffect(() => {
    if (composing || pending || displayed.current?.html === view.html) return
    install(root.current!, view.html)
    displayed.current = view
  }, [view.html, composing, pending])
  useLayoutEffect(() => {
    root.current!.querySelectorAll<HTMLElement>('[data-linked]').forEach(el => delete el.dataset.linked)
    if (hover) root.current!.querySelectorAll<HTMLElement>('[data-ref="' + hover + '"]').forEach(el => el.dataset.linked = 'true')
  }, [hover, view.html, pending])

  async function submit(command: PageRequest) {
    if (!displayed.current) return
    setPending(n => n + 1)
    try { await send(command, '人类', displayed.current.version) }
    finally { setPending(n => n - 1) }
  }
  function commit(group: HTMLElement, action: number) {
    const inputs = group.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[name^="fields."]:enabled')
    const fields = Object.fromEntries(Array.from(inputs)
      .filter(el => el.closest('[data-submit]') === group)
      .map(el => [el.name.slice(7), el instanceof HTMLInputElement && el.type === 'file' ? el.files?.[0] ?? '' : el.value]))
    void submit({ fields, action })
  }
  function fill(target: EventTarget) {
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return
    const group = target.closest<HTMLElement>('[data-submit]')
    if (group && !target.closest('[data-live]')) {
      const button = group.querySelector<HTMLButtonElement>('button[data-commit][data-state="disabled"]')
      if (button) {
        // The submitted draft may now satisfy the button's server-side conditions.
        button.disabled = false
        button.removeAttribute('aria-disabled')
      }
      return
    }
    const ref = control(target)?.dataset.ref
    if (ref && !target.validity.badInput)
      void submit('fill(' + ref + ', ' + JSON.stringify(target.value) + ')')
  }
  return <div className="server-view" ref={root}
    onMouseOver={e => onHover?.(Number(control(e.target)?.dataset.ref) || undefined)}
    onMouseLeave={() => onHover?.()}
    onCompositionStart={() => setComposing(true)}
    onCompositionEnd={e => { setComposing(false); fill(e.target) }}
    onInput={e => {
      const input = e.target
      if (composing || (e.nativeEvent as InputEvent).isComposing) return
      if (input instanceof HTMLSelectElement || (input instanceof HTMLInputElement && input.type !== 'number')) fill(input)
    }}
    onBlur={e => {
      const input = e.target
      if (input instanceof HTMLInputElement && input.type === 'number' && input.value !== input.defaultValue) fill(input)
    }}
    onClick={e => {
      if (!(e.target instanceof Element)) return
      const button = e.target.closest('button')
      if (!button || button.matches(':disabled') || button.closest('[inert]')) return
      e.preventDefault()
      const ref = control(button)?.dataset.ref
      const group = button.closest<HTMLElement>('[data-submit]')
      if (group && button.closest('[data-commit]')) commit(group, Number(ref))
      else if (button.name === 'command') void submit(button.value)
      else if (ref) void submit('click(' + ref + ')')
    }}
    onSubmit={e => e.preventDefault()}
    onKeyDown={e => {
      if (!(e.target instanceof HTMLElement) || composing || e.nativeEvent.isComposing) return
      const dialog = e.target.closest<HTMLElement>('[data-cancel]')
      if (e.key === 'Escape' && dialog) {
        e.preventDefault()
        e.stopPropagation()
        void submit('click(' + dialog.dataset.cancel + ')')
      }
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
        e.preventDefault()
        if (e.target.type === 'number') e.target.blur()
        const group = e.target.closest<HTMLElement>('[data-submit]')
        if (group && !e.target.closest('[data-live]')) commit(group, Number(group.dataset.submit))
      }
      if (e.key === 'Tab' && dialog?.role === 'dialog') {
        const nodes = dialog.querySelectorAll<HTMLElement>('input:enabled,select:enabled,button:enabled')
        const first = nodes[0], last = nodes[nodes.length - 1]
        if (e.shiftKey && (e.target === first || e.target === dialog)) { e.preventDefault(); last?.focus() }
        if (!e.shiftKey && e.target === last) { e.preventDefault(); first?.focus() }
      }
    }}/>
}

// Only a mounted human view subscribes to HTML, including in single-page mode.
export function ServerView({ view, fetch: request, basePath, ...props }: Omit<Props, 'view'> & { view?: PageView } & ClientOptions) {
  const [live, setLive] = useState<PageView>()
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    if (view) return
    return observeView('view-events', data => {
      setLive(data)
      setOffline(false)
    }, () => setOffline(true), { fetch: request, basePath })
  }, [view, request, basePath])
  const current = view ?? live
  if (!view && offline) return <p className="empty">正在重新连接业务页面…</p>
  if (!current) return <p className="empty">正在加载业务页面…</p>
  return <ViewMarkup view={current} {...props}/>
}

export function FrameView({ fetch: request, basePath }: ClientOptions = {}) {
  const [message, setMessage] = useState('')
  const actions = useMemo(() => createPageActions({ fetch: request, basePath }), [request, basePath])
  async function send(command: PageRequest, source: string, version: number) {
    setMessage('')
    try { await actions.send(command, { version }, source) }
    catch (error) { setMessage((error as Error).message) }
  }
  return <main className="iframe-document">
    <ServerView send={send} fetch={request} basePath={basePath}/>
    {message && <div className="toast" role="status">{message}</div>}
  </main>
}
