import { defineApp, definePage, defineRoutes } from '@linghao-ai/mdui'

const manifest = defineRoutes({
  '/': { title: '文件示例' }, '/files': { title: '订单文件', description: '下载模板、校验订单号、导出结果' },
})

const editor = definePage({
  path: '/files', title: '订单文件',
  initialState: () => ({ title: '订单', count: 0 }),
  onOpen: state => ({ state, message: '已打开订单文件' }),
  onBack: state => ({ state, message: '返回' }),
  render(state, { Page, Section, Form, Field, Action, Text }) {
    return Page({ title: '订单文件', children: [
      Section({ title: '校验订单', children: [
        Text('请上传 UTF-8 文本，每行一个数字订单号。仅保留校验数量。'),
        Action({ name: 'orders.template', label: '下载模板', onExecute: () => ({
          state, message: '模板', download: new File(['1001\n1002\n'], '订单模板.txt', { type: 'text/plain' }),
        }) }),
        Form({ name: 'check', children: [
          Field({ name: 'attachment', type: 'file', label: '订单号文件', accept: '.txt', maxBytes: 65536, required: true }),
          Action({ name: 'orders.check', label: '上传并校验', submit: true, async onExecute(files) {
            const file = files.get('attachment')!
            const lines = (await file.text()).trim().split(/\r?\n/)
            if (!lines.every(v => /^\d{1,20}$/.test(v))) throw Error('文件中每行应为一个数字订单号')
            return { state: { ...state, count: lines.length }, message: '已校验 ' + lines.length + ' 个订单号' }
          } }),
        ] }),
      ] }),
      Section({ title: '导出结果', children: [
        Text('已校验 ' + state.count + ' 个订单号'),
        Form({ name: 'export', children: [
          Field({ name: 'title', label: '报告标题', type: 'text', value: state.title, required: true,
            onChange: title => ({ state: { ...state, title }, message: '已设置标题' }) }),
          Action({ name: 'orders.report', label: '导出报告', submit: true, onExecute: () => ({
            state, message: '报告', download: new File([state.title + '\n已校验 ' + state.count + ' 个订单号\n'],
              '校验报告.txt', { type: 'text/plain' }),
          }) }),
        ] }),
      ] }),
    ] })
  },
})

export const filesApp = defineApp({ manifest, initialState: editor.initialState, pages: { '/files': editor.describe } })
