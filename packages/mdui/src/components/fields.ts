import { maxFileBytes } from '../protocol.js'
import type { Availability, FieldAvailability, OptionRestrictions } from './availability.js'
import type { Change } from './index.js'

// A schema describes the value accepted by the application. It contains no
// renderer, callback or transient UI state and can travel with a page snapshot.
type Base = { name: string; label: string; required?: boolean; description?: string }
type Text = { type: 'text'; maxLength?: number }
type DateOnly = { type: 'date'; min?: string; max?: string }
type Numeric = { type: 'integer' | 'number'; min?: number; max?: number }
type Choice = { type: 'enum'; options: readonly string[] }
type Upload = { type: 'file'; accept?: string; maxBytes?: number }
type Flag = { type: 'boolean' }
export type FieldSchema = Base & (Text | DateOnly | Numeric | Choice | Flag | Upload)
export type FieldType = FieldSchema['type']
export type FieldValue = string | number | boolean | null
type Handler<S, V> = {
  value?: V | null
  validate?: (value: V) => boolean | void | Promise<boolean | void>
  onChange: (value: V) => Change<S> | Promise<Change<S>>
}
type Nullable<S, V> = ({ required: true } & Handler<S, V>) | ({ required?: false } & Handler<S, V | null>)
export type FieldDefinition<S> = Base & FieldAvailability & (
  | ((Text | DateOnly | (Choice & OptionRestrictions)) & Handler<S, string>)
  | (Numeric & Nullable<S, number>)
  | (Flag & Nullable<S, boolean>)
  | (Upload & { value?: never })
)
export type ActionDefinition<S> = Availability & {
  name: string; label: string; danger?: boolean; batchBoundary?: boolean
} & (
  | { submit: true; onExecute: (files: ReadonlyMap<string, File>) => Change<S> | Promise<Change<S>> }
  | { submit?: false; onExecute: () => Change<S> | Promise<Change<S>> }
)

export function checkName(name: string) {
  if (typeof name !== 'string' || !/^[a-zA-Z_][\w.-]{0,79}$/.test(name) || name === 'back') throw Error('无效的业务名称 ' + name)
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function fieldSchema(def: FieldSchema): FieldSchema {
  checkName(def.name)
  const { name, label, type, required, description } = def
  const base = { name, label, required, description }
  if (!label.trim()) throw Error('缺少字段标签 ' + name)
  switch (type) {
    case 'file': {
      const maxBytes = def.maxBytes ?? maxFileBytes
      const accept = def.accept?.toLowerCase().split(',').map(v => v.trim()).join(',')
      if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > maxFileBytes) throw Error(label + ' 文件大小限制无效')
      if (accept !== undefined && !accept.split(',').every(v =>
        /^(?:\.[a-z0-9][\w.-]*|[\w.+-]+\/(?:\*|[\w.+-]+))$/.test(v))) throw Error(label + ' 文件类型限制无效')
      return { ...base, type, accept, maxBytes }
    }
    case 'text': {
      const maxLength = def.maxLength ?? 40
      if (!Number.isInteger(maxLength) || maxLength < 1 || maxLength > 40) throw Error(label + ' 长度应为 1 至 40')
      return { ...base, type, maxLength }
    }
    case 'date': {
      const { min, max } = def
      if ((min !== undefined && !validDate(min)) || (max !== undefined && !validDate(max)) || (min && max && min > max))
        throw Error(label + ' 的日期范围无效')
      return { ...base, type, min, max }
    }
    case 'integer': case 'number': {
      const { min, max } = def
      const valid = type === 'integer' ? Number.isSafeInteger : Number.isFinite
      if ((min !== undefined && !valid(min)) || (max !== undefined && !valid(max)) ||
        (min !== undefined && max !== undefined && min > max)) throw Error(label + ' 的数值范围无效')
      return { ...base, type, min, max }
    }
    case 'enum': {
      const options = [...def.options]
      if (!options.length || new Set(options).size !== options.length ||
        options.some(v => !v.trim() || v.length > 40 || /[\x00-\x1f\x7f\u2028\u2029]/.test(v)))
        throw Error(label + ' 的选项无效或重复')
      return { ...base, type, options }
    }
    case 'boolean': return { ...base, type }
    default: throw Error('未知字段类型 ' + type)
  }
}

// The transport uses the existing fill(ref, string) command. Convert once,
// on the server, before invoking either user validation or the business handler.
function parseValue(schema: FieldSchema, raw: string): FieldValue {
  const { label, type } = schema
  if (schema.required && !raw.trim()) throw Error(label + '为必填项')
  if (raw === '') return type === 'number' || type === 'integer' || type === 'boolean' ? null : ''
  switch (schema.type) {
    case 'file': throw Error('文件只能通过表单上传')
    case 'text':
      if (raw.length > (schema.maxLength ?? 40)) throw Error(label + '超过最大长度 ' + schema.maxLength)
      return raw
    case 'date':
      if (!validDate(raw)) throw Error('请输入有效的' + label + '，格式为 YYYY-MM-DD')
      if (schema.min && raw < schema.min) throw Error(label + '不能早于 ' + schema.min)
      if (schema.max && raw > schema.max) throw Error(label + '不能晚于 ' + schema.max)
      return raw
    case 'enum':
      if (!schema.options.includes(raw)) throw Error(label + '可选值为 ' + schema.options.join('、'))
      return raw
    case 'boolean':
      if (raw !== 'true' && raw !== 'false') throw Error(label + '只能填写 true 或 false')
      return raw === 'true'
    case 'number': case 'integer': {
      const value = Number(raw)
      if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) || !Number.isFinite(value))
        throw Error(label + '须为有效数字')
      if (type === 'integer' && (!/^-?\d+$/.test(raw) || !Number.isSafeInteger(value))) throw Error(label + '须为安全整数')
      if (schema.min !== undefined && value < schema.min) throw Error(label + '不能小于 ' + schema.min)
      if (schema.max !== undefined && value > schema.max) throw Error(label + '不能大于 ' + schema.max)
      return value
    }
  }
}

export function bindField<S>(def: Exclude<FieldDefinition<S>, Upload>) {
  const schema = fieldSchema(def)
  const value = def.value == null ? '' : String(def.value)
  // A required field may start empty, but a supplied value must fit its schema.
  if (value !== '') parseValue(schema, value)
  const { validate, onChange } = def as Handler<S, FieldValue>
  return {
    schema, value,
    async apply(raw: string) {
      const parsed = parseValue(schema, raw)
      if (await validate?.(parsed) === false) throw Error(schema.label + '校验失败')
      return onChange(parsed)
    },
  }
}
