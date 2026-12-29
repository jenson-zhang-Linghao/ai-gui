import { defineApp, defineModule, definePage, defineRoutes } from '@linghao-ai/mdui'

type Context = { warehouse?: string; stock?: number }

export default defineModule({
  code: 'inventory',
  name: '库存盘点',
  version: '1.0.0',
  createApp({ warehouse = '杭州仓', stock = 12 }: Context = {}) {
    if (typeof warehouse !== 'string' || !warehouse.trim() || !Number.isSafeInteger(stock) || stock < 0)
      throw Error('请提供仓库名称和非负整数库存')
    const manifest = defineRoutes({
      '/': { title: warehouse + ' · 库存盘点' },
      '/stock': { title: '查看库存', description: '查询余量，模拟领用一件' },
    })
    const page = definePage({
      path: '/stock', title: '查看库存', initialState: () => stock,
      onOpen: state => ({ state, message: '打开库存' }),
      onBack: state => ({ state, message: '返回' }),
      render(state, { Page, Text, Button }) {
        return Page({ title: '查看库存', children: [
          Text('无线鼠标剩余 ' + state + ' 件'),
          Button('领用一件', () => ({ state: state - 1, message: '已领用一件' }),
            { id: 'stock.take', disabled: state === 0 && '库存不足' }),
        ] })
      },
    })
    return defineApp({ manifest, initialState: page.initialState, pages: { '/stock': page.describe } })
  },
})
