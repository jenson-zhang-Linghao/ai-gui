import { DefaultField, type HumanFieldProps } from '@linghao-ai/ai-gui/react'
import { X } from 'lucide-react'

// Two human affordances share one logical field and one action reference.
export function PlannedDate(props: HumanFieldProps) {
  return <div className="planned-date">
    <DefaultField {...props}/>
    {props.clear && <button {...props.clearButton} className="icon" title="清空计划日期"
      aria-label="清空计划日期" disabled={!props.value} onClick={props.clear}><X size={15}/></button>}
  </div>
}
