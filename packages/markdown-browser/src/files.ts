// Shared by the SDK, the workbench and the server. Files travel only in binary parts.
export const maxFileBytes = 10 * 1024 * 1024
export type FileLimits = { accept?: string; maxBytes?: number }

export function isFile(value: unknown): value is File {
  return typeof File !== 'undefined' && value instanceof File
}

export function validFilename(name: string) {
  return name.trim() !== '' && name !== '.' && name !== '..' && name.length <= 255 &&
    !/[\x00-\x1f\x7f/\\:\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(name)
}

export function fileError(file: File, limits: FileLimits) {
  if (!validFilename(file.name)) return '文件名无效'
  if (file.size > (limits.maxBytes ?? maxFileBytes)) return '文件超过大小限制'
  if (limits.accept && !limits.accept.toLowerCase().split(',').some(rule => {
    const type = rule.trim()
    if (type.startsWith('.')) return file.name.toLowerCase().endsWith(type)
    if (type.endsWith('/*')) return file.type.startsWith(type.slice(0, -1))
    return file.type === type
  })) return '文件类型不符合要求，允许 ' + limits.accept
}

export function describeFile(file: File) {
  return file.name + ' (' + file.size + ' B)'
}

export function encodeRequest(data: object): FormData | string {
  if (!('fields' in data) || !data.fields || typeof data.fields !== 'object') return JSON.stringify(data)
  const entries = Object.entries(data.fields)
  if (!entries.some(([, v]) => isFile(v))) return JSON.stringify(data)
  const form = new FormData()
  const fields = Object.fromEntries(entries.filter(([, v]) => !isFile(v)))
  form.set('request', JSON.stringify({ ...data, fields }))
  let bytes = 0
  for (const [key, value] of entries) {
    if (!isFile(value)) continue
    bytes += value.size
    if (bytes > maxFileBytes) throw Error('上传文件总大小超过限制')
    form.set('fields.' + key, value)
  }
  return form
}

// Only an explicit attachment is a download. Never navigate to a supplied URL.
export async function readAttachment(response: Response): Promise<File | undefined> {
  const header = response.headers.get('content-disposition') ?? ''
  if (!response.ok || !/^attachment(?:;|$)/i.test(header)) return
  const encoded = /;\s*filename\*=UTF-8''([^;]+)/i.exec(header)?.[1]
  const name = encoded ? decodeURIComponent(encoded) : /;\s*filename="([^"]+)"/i.exec(header)?.[1]
  if (!name || !validFilename(name)) throw Error('下载文件名无效')
  const reader = response.body?.getReader()
  if (!reader) throw Error('下载缺少响应体')
  const chunks: ArrayBuffer[] = []
  let bytes = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > maxFileBytes) {
      await reader.cancel()
      throw Error('下载文件超过大小限制')
    }
    chunks.push(value.slice().buffer)
  }
  const type = response.headers.get('content-type')?.split(';')[0] ?? 'application/octet-stream'
  return new File(chunks, name, { type })
}
