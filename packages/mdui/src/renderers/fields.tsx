import { optionReason, type OptionRestrictions } from '../components/availability.js'
import React, { useEffect, useState } from 'react'
import type { FieldSchema, FieldType, FieldValue } from '../components/fields.js'

type InputState = { form?: string; name?: string; disabled?: boolean; readOnly?: boolean }
export type HumanFieldProps = InputState & OptionRestrictions & {
  field: FieldSchema
  value: string
  setValue: (value: FieldValue) => void
  clear?: () => void
  clearButton?: React.ButtonHTMLAttributes<HTMLButtonElement>
}
export type HumanFieldRenderers = Partial<Record<FieldType, React.ComponentType<HumanFieldProps>>>
export type HumanActionProps = { buttonProps?: React.ButtonHTMLAttributes<HTMLButtonElement>; name: string; label: string; danger?: boolean; disabled?: boolean; busy?: boolean; execute: () => void }

// Retain local keystrokes and IME composition until the server catches up.
export function DraftInput({ name, form, label, value: current, required, description, maxLength = 40, setValue, disabled, readOnly }: InputState & {
  label: string; value: string; required?: boolean; description?: string; maxLength?: number
  setValue: (value: string) => void
}) {
  const [draft, setDraft] = useState(current)
  const [typing, setTyping] = useState(false)
  const [pending, setPending] = useState(0)
  useEffect(() => { if (!typing && !pending) setDraft(current) }, [current, typing, pending])
  function update(value: string) {
    setDraft(value)
    if (value === current && value === draft) return
    setPending(n => n + 1)
    Promise.resolve(setValue(value)).finally(() => setPending(n => n - 1))
  }
  return <input name={name} form={form} disabled={disabled} readOnly={readOnly} required={required} title={description} aria-label={label} placeholder={label} maxLength={maxLength} value={draft}
    onCompositionStart={() => setTyping(true)}
    onCompositionEnd={e => { setTyping(false); update(e.currentTarget.value) }}
    onChange={e => typing ? setDraft(e.target.value) : update(e.target.value)} />
}

// Allow intermediate editing states such as "-" and "1." without committing
// them as an empty value. Commit a complete number on blur or Enter.
function NumericInput({ name, form, field, value, setValue, disabled, readOnly }: HumanFieldProps) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  if (field.type !== 'integer' && field.type !== 'number') return null
  return <input name={name} form={form} disabled={disabled} readOnly={readOnly} aria-label={field.label} type="number" min={field.min} max={field.max}
    step={field.type === 'integer' ? 1 : 'any'} required={field.required} value={draft}
    onChange={e => setDraft(e.currentTarget.value)}
    onKeyDown={e => {
      if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
      if (e.key === 'Escape') setDraft(value)
    }}
    onBlur={e => {
      if (draft !== value && e.currentTarget.validity.valid) setValue(draft)
      setDraft(value)
    }}/>
}

export function DefaultField(props: HumanFieldProps) {
  const { field, value, setValue } = props
  const input = { name: props.name, form: props.form, 'aria-label': field.label, value, required: field.required, title: field.description }
  switch (field.type) {
    case 'file':
      return <input type="file" form={props.form} name={props.name} aria-label={field.label} required={field.required}
        accept={field.accept} disabled={props.disabled || props.readOnly} title={field.description}/>
    case 'boolean': case 'enum': {
      const options = field.type === 'boolean' ? ['true', 'false'] : field.options
      return <select disabled={props.disabled || props.readOnly} {...input} onChange={e => setValue(e.currentTarget.value)}>
        {(!field.required || !value) && <option value="" disabled={field.required}>未设置</option>}
        {options.map(v => <option key={v} value={v} disabled={!!optionReason(props, v)} title={optionReason(props, v)}>{field.type === 'boolean' ? (v === 'true' ? '是' : '否') : v}</option>)}
      </select>
    }
    case 'date':
      return <input disabled={props.disabled} readOnly={props.readOnly} {...input} type="date" min={field.min ?? '0001-01-01'} max={field.max ?? '9999-12-31'}
        onChange={e => { if (!e.currentTarget.validity.badInput) setValue(e.currentTarget.value) }}/>
    case 'integer': case 'number': return <NumericInput {...props}/>
    case 'text':
      return <DraftInput disabled={props.disabled} readOnly={props.readOnly} {...field} form={props.form} name={props.name} value={value} setValue={setValue}/>
  }
}
