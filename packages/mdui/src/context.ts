import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { deflateRawSync, inflateRawSync } from 'node:zlib'

// Same deployment key and scope on every replica. No per-client state here.
export function contextCodec(scope: string, configured = process.env.MDUI_VIEW_KEY ?? process.env.AI_GUI_VIEW_KEY) {
  const key = configured === undefined ? randomBytes(32) : Buffer.from(configured, 'base64url')
  if (key.length !== 32) throw Error('MDUI_VIEW_KEY 应为 32 个随机字节的 Base64 编码')
  // This authenticated prefix is part of the v1 wire format. Keep existing views valid.
  const aad = Buffer.from('ai-gui/v1/' + scope)
  const limit = 1024 * 1024
  return {
    encode(json: string) {
      if (Buffer.byteLength(json) > limit) throw Error('页面上下文过大')
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      cipher.setAAD(aad)
      const data = cipher.update(deflateRawSync(json))
      return Buffer.concat([iv, data, cipher.final(), cipher.getAuthTag()]).toString('base64url')
    },
    decode(value: string) {
      const bytes = Buffer.from(value, 'base64url')
      if (bytes.length <= 28 || bytes.toString('base64url') !== value) throw Error('无效页面上下文')
      const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
      cipher.setAAD(aad)
      cipher.setAuthTag(bytes.subarray(-16))
      const data = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()])
      return inflateRawSync(data, { maxOutputLength: limit }).toString()
    },
  }
}

// A deterministic application initializer acts as the base on every worker.
// Array length changes replace the array. Otherwise only changed paths travel.
type Step = [string[], unknown?]
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
export function changes(base: unknown, current: unknown) {
  const edits: Step[] = []
  function compare(a: unknown, b: unknown, path: string[]) {
    if (a === b) return
    if (!record(a) || !record(b) || Array.isArray(a) !== Array.isArray(b) ||
      (Array.isArray(a) && a.length !== b.length)) {
      edits.push([path, b])
      return
    }
    for (const key of Object.keys(a)) if (!Object.hasOwn(b, key)) edits.push([[...path, key]])
    for (const [key, value] of Object.entries(b)) compare(a[key], value, [...path, key])
  }
  compare(base, current, [])
  return edits
}

export function rebuild<S>(base: S, changes: Step[]): S {
  const root = structuredClone(base)
  for (const step of changes) {
    const [path, value] = step
    if (!path.length) return value as S
    let target: unknown = root
    for (const parent of path.slice(0, -1)) {
      if (!record(target) || !Object.hasOwn(target, parent)) throw Error('页面上下文版本不兼容')
      target = target[parent]
    }
    if (!record(target)) throw Error('无效页面上下文')
    const key = path.at(-1)!
    if (step.length === 1) delete target[key]
    else Object.defineProperty(target, key, { value, writable: true, configurable: true, enumerable: true })
  }
  return root
}
