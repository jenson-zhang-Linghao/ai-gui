import { isAvailable, optionReason, type FieldAvailability, type OptionRestrictions } from '../components/availability.js'
import type { FieldSchema, FieldType } from '../components/fields.js'

export type AIFieldRenderers = Partial<Record<FieldType, (props: {
  field: FieldSchema; value: string; defaultText: string
}) => string>>

// Labels, references and constraints stay visible even when a project
// supplies a different textual representation of the current value.
export function describeField(field: FieldSchema, value: string, renderers: AIFieldRenderers,
  control: FieldAvailability & OptionRestrictions) {
  const hints: string[] = []
  switch (field.type) {
    case 'file':
      if (field.accept) hints.push('允许 ' + field.accept)
      hints.push('最多 ' + field.maxBytes + ' B')
      break
    case 'date': hints.push('YYYY-MM-DD'); break
    case 'integer': hints.push('整数'); break
    case 'number': hints.push('数字'); break
    case 'text': hints.push('文本，最多 ' + field.maxLength + ' 字符'); break
    case 'boolean': hints.push('true / false'); break
    case 'enum': {
      const choices = field.options.filter(v => !optionReason(control, v))
      if (choices.length) hints.push((isAvailable(control) ? '可选 ' : '枚举 ') + choices.map(v => JSON.stringify(v)).join(' / '))
      break
    }
  }
  if ('min' in field && field.min !== undefined) hints.push('≥ ' + field.min)
  if ('max' in field && field.max !== undefined) hints.push('≤ ' + field.max)
  if (field.required) hints.push('必填')
  else if (isAvailable(control)) hints.push('可用 "" 清空')
  if (field.description) hints.push(field.description)
  const raw = !value || field.type === 'text' || field.type === 'enum' ? JSON.stringify(value) : value
  const defaultText = value || field.type === 'file' ? raw : '未设置'
  const format = renderers[field.type]
  const text = format ? format({ field, value, defaultText }) : defaultText
  if (typeof text !== 'string' || !text.trim()) throw Error(field.name + ' 需要返回非空文本')
  return raw + (hints.length ? ' (' + hints.join('，') + ')' : '') + (text === raw ? '' : ' · ' + text)
}
