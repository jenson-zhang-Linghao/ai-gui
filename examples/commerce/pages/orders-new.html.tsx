import React from 'react'
import { ClipboardList, Package, ShoppingBag, Ticket, Truck, UserRound, X } from 'lucide-react'
import type { ModalTemplateProps } from '@linghao-ai/mdui/ssr'

const icons = { 选择客户: UserRound, 选择商品: Package, 选择优惠券: Ticket, 选择配送: Truck }

export default function OrderEditor({ page, field, button, hint, row, close }: ModalTemplateProps) {
  const Icon = icons[page.title as keyof typeof icons] ?? (page.kind === 'confirm' ? ClipboardList : ShoppingBag)
  const items = page.rows ?? []
  const search = items[0]?.style === 'search' ? items[0] : undefined
  return <>
    <div className="dialog-top">
      <div className="modal-icon"><Icon size={19}/></div>
      <div><h2>{page.title}</h2><p>{page.description}</p></div>
      <button className="icon" {...close} aria-label={page.presentation === 'modal' ? '关闭弹窗' : '取消新增'}><X/></button>
    </div>
    <div className="dialog-body">
      {search && row(search, 0)}
      {page.fields.map(input => <label key={input.ref}>
        {input.label}{field(input)}{hint(input)}
      </label>)}
      {items.map((item, index) => item !== search && row(item, index))}
    </div>
    <div className="dialog-bottom">
      {hint(page.submit)}
      <button {...button(page.cancel)}>{page.cancel.label}</button>
      <button className={page.submit.danger ? 'danger' : 'primary'} {...button(page.submit)}>{page.submit.label}</button>
    </div>
  </>
}
