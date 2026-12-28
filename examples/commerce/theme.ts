import { LayoutGrid, Users, FilePlus2, ContactRound, ChartColumn, UserRound, Package, ShoppingBag, Ticket, Truck,
  ClipboardList, Mouse, Keyboard, Headphones, Speaker, Zap, Camera, HardDrive, Cable, Battery, Monitor } from 'lucide-react'
import { createHuman } from 'ai-gui/react'

export const pageIcons = { '/': LayoutGrid, '/orders': ShoppingBag, '/orders/new': FilePlus2, '/stats': ChartColumn, '/customers': ContactRound, '/users': Users }
const productIcons = [Mouse, Keyboard, Monitor, Headphones, Speaker, Zap, Camera, HardDrive, Cable, Battery]

export const Human = createHuman({
  icons: pageIcons,
  summaryNote: page => page.path === '/orders' ? ' · 有效订单含待付款，不含已取消' : '',
  linkTitle: label => '查看用户 ' + label,
  dialogIcon: page => page.title === '选择客户' ? UserRound : page.title === '选择商品' ? Package :
    page.title === '选择优惠券' ? Ticket : page.title === '选择配送' ? Truck :
    page.kind === 'confirm' ? ClipboardList : ShoppingBag,
  itemIcon: (page, row) => page.title === '选择商品' ? productIcons[Number(row.aliases?.[0]?.slice(1)) - 1] ?? Package : undefined,
})
