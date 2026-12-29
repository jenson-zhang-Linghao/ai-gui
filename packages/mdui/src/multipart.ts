import type { IncomingMessage } from 'node:http'
import { maxFileBytes } from './protocol.js'
import { nativeSubmission } from './submission.js'

export class TooLarge extends Error {}

// Bound the entire envelope before parsing, including chunked transfers and multipart overhead.
export async function multipart(req: IncomingMessage, allowNative: boolean) {
  const limit = maxFileBytes + 1_500_000
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > limit) throw new TooLarge()
    chunks.push(chunk)
  }
  const form = await new Response(Buffer.concat(chunks), {
    headers: { 'Content-Type': req.headers['content-type']! },
  }).formData()
  const native = !form.has('request')
  if (native && !allowNative) throw Error()
  const seen = new Set<string>()
  const text = new URLSearchParams()
  const files = new Map<string, File>()
  let total = 0
  for (const [key, part] of form) {
    if (seen.has(key)) throw Error()
    seen.add(key)
    if (typeof part === 'string') {
      if ((!native && key !== 'request') || part.length > 1_500_000) throw Error()
      text.set(key, part)
    } else {
      if (!key.startsWith('fields.') || key.length === 7) throw Error()
      if (native && !part.name && !part.size) continue
      total += part.size
      if (total > maxFileBytes) throw new TooLarge()
      files.set(key.slice(7), part)
    }
  }
  const data = native ? nativeSubmission(text.toString()) : JSON.parse(text.get('request')!)
  if (!data?.action || !data.fields || typeof data.fields !== 'object' || Array.isArray(data.fields)) throw Error()
  for (const [name, file] of files) {
    if (Object.hasOwn(data.fields, name)) throw Error()
    Object.defineProperty(data.fields, name, { value: file, enumerable: true })
  }
  return { data, native }
}
