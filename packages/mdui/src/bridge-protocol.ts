export type BridgeValue = null | boolean | number | string | BridgeValue[] | { [key: string]: BridgeValue }
export type BridgeData = Record<string, BridgeValue>
export type BridgePage = { path: string; version: number; title?: string; data?: BridgeData }

export type BridgeCommands = {
  init: BridgeData
  open: { path: string }
  back: Record<string, never>
  refresh: Record<string, never>
  sync: BridgePage
  highlight: { ref: number | null }
  focus: { ref: number }
}
export type BridgeEvents = {
  navigate: BridgePage
  change: BridgePage
  action: { action: string; version: number; data?: BridgeData }
  resize: { height: number; width?: number }
  error: { message: string }
}
export type BridgeResult = { ok: true; value: BridgeValue } | { ok: false; error: string }
type Empty = Record<string, never>
export type Payloads = BridgeCommands & BridgeEvents & {
  hello: Empty; ready: Empty; destroy: Empty; result: BridgeResult
}
export type Kind = keyof Payloads
export type BridgeMessage<K extends Kind = Kind> = { [T in K]: {
  protocol: 'mdui-bridge'
  version: '1'
  appCode: string
  requestId: string
  sessionId: string
  type: `mdui:${T}`
  payload: Payloads[T]
} }[K]

export function id() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
}

export function checkOrigin(origin: string) {
  const url = new URL(origin)
  if (!['http:', 'https:'].includes(url.protocol) || (origin !== url.origin && origin !== url.origin + '/'))
    throw Error('MDUI Bridge origin 必须是明确的 HTTP(S) 源')
  return url.origin
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
}

// Structured clone also supports cycles, Maps and binary objects. The wire format only accepts bounded JSON.
export function json(value: unknown): value is BridgeValue {
  let budget = 65536
  function visit(v: unknown, depth: number): boolean {
    if (--budget < 0 || depth > 16) return false
    if (typeof v === 'string') return (budget -= v.length) >= 0
    if (v === null || typeof v === 'boolean' || typeof v === 'number' && Number.isFinite(v)) return true
    if (Array.isArray(v)) {
      if (v.length > budget || Object.keys(v).length !== v.length) return false
      for (let i = 0; i < v.length; i++) if (!visit(v[i], depth + 1)) return false
      return true
    }
    if (!record(v)) return false
    for (const key of Object.keys(v)) {
      if (key === '__proto__' || (budget -= key.length) < 0 || !visit(v[key], depth + 1)) return false
    }
    return true
  }
  return visit(value, 0)
}

const positive = (n: unknown) => Number.isSafeInteger(n) && Number(n) > 0
const path = (s: unknown) => typeof s === 'string' && /^\/(?:[\w-]+(?:\/[\w-]+)*)?$/.test(s)
const text = (s: unknown) => typeof s === 'string' && s.trim().length > 0
const identifier = (s: unknown) => typeof s === 'string' && /^[\w-]{1,128}$/.test(s)
const empty = (p: Record<string, unknown>) => !Object.keys(p).length
const page = (p: Record<string, unknown>) => path(p.path) && positive(p.version)
  && (p.title === undefined || typeof p.title === 'string') && (p.data === undefined || record(p.data))

export const commands = {
  init: () => true, open: p => path(p.path), back: empty, refresh: empty, sync: page,
  highlight: p => p.ref === null || positive(p.ref), focus: p => positive(p.ref),
} satisfies Validators<keyof BridgeCommands>
export const events = {
  navigate: page, change: page,
  action: p => text(p.action) && positive(p.version) && (p.data === undefined || record(p.data)),
  resize: p => positive(p.height) && (p.width === undefined || positive(p.width)),
  error: p => text(p.message),
} satisfies Validators<keyof BridgeEvents>
type Validators<K extends string> = Record<K, (payload: Record<string, unknown>) => boolean>
const validators: Validators<Kind> = {
  ...commands, ...events, hello: empty, ready: empty, destroy: empty,
  result: p => p.ok === true ? Object.hasOwn(p, 'value') : p.ok === false && text(p.error),
}

export function valid(value: unknown, appCode: string): value is BridgeMessage {
  if (!record(value) || value.protocol !== 'mdui-bridge' || value.version !== '1' || value.appCode !== appCode
    || !identifier(value.requestId) || typeof value.type !== 'string' || !value.type.startsWith('mdui:')) return false
  const kind = value.type.slice(5)
  return Object.hasOwn(validators, kind) && (kind === 'hello' ? value.sessionId === '' : identifier(value.sessionId))
    && record(value.payload) && json(value.payload) && validators[kind as Kind](value.payload)
}
