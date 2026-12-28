import { defineRoutes } from 'ai-gui'
import Menu from '../generated/menu.ai.mdx.js'
import Orders from '../generated/orders.ai.mdx.js'
import NewOrder from '../generated/orders-new.ai.mdx.js'
import Customers from '../generated/customers.ai.mdx.js'
import Stats from '../generated/stats.ai.mdx.js'
import Users from '../generated/users.ai.mdx.js'

export const manifest = defineRoutes({
  '/': { title: '功能菜单', template: Menu },
  '/orders': { title: '订单查询', template: Orders, aliases: ['订单管理'],
    description: '查订单，编辑、取消、模拟付款、发货和完成。可接「新增订单」' },
  '/orders/new': { title: '新增订单', template: NewOrder,
    description: '选择客户、商品、配送和优惠券，核对后创建' },
  '/customers': { title: '客户管理', template: Customers,
    description: '新增或编辑客户，查城市和等级。可接「客户名/订单」「客户名/开单」' },
  '/stats': { title: '经营统计', template: Stats,
    description: '按状态或客户汇总应付与已收款。可接「行名/查订单」' },
  '/users': { title: '用户管理', template: Users,
    description: '新增账号、修改角色、启用或禁用。可接「用户名/订单」' },
})
