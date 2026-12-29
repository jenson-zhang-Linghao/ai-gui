import { Package } from 'lucide-react'
import { createHuman } from '@linghao-ai/mdui/ssr'
import MenuHtml from './pages/menu.html'
import UsersHtml, { UserEditor } from './pages/users.html'
import CustomersHtml, { CustomerEditor } from './pages/customers.html'
import StatsHtml from './pages/stats.html'
import OrderEditor from './pages/orders-new.html'
import OrdersHtml from './pages/orders.html'
import { productIcons } from './icons'

export const Human = createHuman({
  menus: { '/': MenuHtml },
  lists: { '/orders': OrdersHtml, '/users': UsersHtml, '/customers': CustomersHtml, '/stats': StatsHtml },
  editors: { '/users': UserEditor, '/customers': CustomerEditor },
  modals: { '/orders': OrderEditor, '/orders/new': OrderEditor },
  itemIcon: (page, row) => page.title === '选择商品' ? productIcons[Number(row.aliases?.[0]?.slice(1)) - 1] ?? Package : undefined,
})
