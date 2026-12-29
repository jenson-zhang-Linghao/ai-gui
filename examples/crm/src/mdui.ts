/// <reference types="@linghao-ai/mdui/mdx/types" />
import { defineApp, defineModule, definePage, defineRoutes } from '@linghao-ai/mdui'
import menu from './menu.mdl.mdx'

type Context = { company?: string; customers?: readonly string[] }

export default defineModule({
  code: 'crm',
  name: '客户管理',
  version: '1.0.0',

  createApp({ company = '示例公司', customers = [] }: Context = {}) {
    const manifest = defineRoutes({
      '/': { title: company + ' · 客户管理', template: menu },
      '/customers': { title: '客户登记', description: '查看名单，登记新客户' },
    })
    const page = definePage({
      path: '/customers', title: '客户登记',
      initialState: () => ({ names: [...customers], draft: '' }),
      onOpen: state => ({ state, message: '打开客户登记' }),
      onBack: state => ({ state, message: '返回' }),
      render(state, { Page, Text, Form, Input, Button }) {
        return Page({ title: '客户登记', children: [
          Text('客户名单 · ' + state.names.join('、')),
          Form({ name: 'customer', children: [
            Input('姓名', state.draft, draft => ({
              state: { ...state, draft }, message: '已填写姓名',
            }), { name: 'name', required: true }),
            Button('登记', () => {
              const name = state.draft.trim()
              if (!name || state.names.includes(name)) throw Error('请填写尚未登记的姓名')
              return { state: { names: [...state.names, name], draft: '' }, message: '已登记 ' + name }
            }, { id: 'customer.add', submit: true }),
          ] }),
        ] })
      },
    })
    return defineApp({ manifest, initialState: page.initialState, pages: { '/customers': page.describe } })
  },
})
