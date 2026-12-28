// Separate process: only the HTTP origin crosses the test boundary.
import { createAgent } from '../examples/shared/adapters/pi-agent'
import { call, click, config, scripted } from './pi-stream'
import { parseLine } from '@linghao-ai/ai-gui/protocol'

const agent = createAgent(process.argv[2], {}, config, scripted([
  click('编辑'),
  context => {
    const user = context.messages.at(-1)
    if (user?.role !== 'user' || typeof user.content !== 'string') throw Error('缺少页面')
    const tokens = user.content.split('\n').flatMap(parseLine)
    const name = tokens.find(t => t.kind === 'field' && t.label === '姓名')
    const save = tokens.find(t => t.kind === 'submit')
    if (name?.kind !== 'field' || save?.kind !== 'submit') throw Error('缺少编辑操作')
    return call('submit', { action: save.ref, fields: { [name.name]: '张三丰' }, done: true })
  },
]))
await agent.run('把张三改名为张三丰并保存')
console.log(JSON.stringify(agent.status))
