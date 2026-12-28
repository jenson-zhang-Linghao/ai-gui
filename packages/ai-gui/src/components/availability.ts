import type { Control } from './index.js'

// State belongs to the current snapshot, not to an action's stable identity.
// A string both activates the state and explains it to humans and agents.
export type Availability = {
  disabled?: boolean | string
  busy?: boolean | string
}
export type FieldAvailability = Availability & { readOnly?: boolean | string }
export type OptionRestrictions = { disabledOptions?: Readonly<Record<string, string>> }
export type ControlState = 'enabled' | 'disabled' | 'busy' | 'readOnly'

export function controlState(c: FieldAvailability): ControlState {
  return c.busy ? 'busy' : c.disabled ? 'disabled' : c.readOnly ? 'readOnly' : 'enabled'
}

export function isAvailable(c: FieldAvailability) {
  return controlState(c) === 'enabled'
}

const labels = { disabled: '暂不可用', busy: '处理中', readOnly: '只读' }
export function controlHint(c: FieldAvailability): string | undefined {
  const state = controlState(c)
  if (state === 'enabled') return
  const reason = c[state]
  return labels[state] + (typeof reason === 'string' && reason.trim() ? ' · ' + reason.trim() : '')
}

export function optionReason(c: OptionRestrictions, value: string) {
  const blocked = c.disabledOptions
  if (blocked && Object.hasOwn(blocked, value)) return blocked[value] || '暂不可选'
}

export function assertAvailable(c: FieldAvailability & { label: string }) {
  const hint = controlHint(c)
  if (hint) throw Error(c.label + '（' + hint + '）')
}

export function assertWritable(c: Control, value?: string) {
  assertAvailable(c)
  if (value === undefined) return
  const reason = optionReason(c, value)
  if (reason) throw Error(c.label + '的选项“' + value + '”暂不可选 · ' + reason)
}
