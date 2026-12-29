import { createModuleMiddleware } from '@linghao-ai/mdui/server'

export const basePath = '/ai/crm'

export function mount(mod) {
  return createModuleMiddleware(mod, {
    basePath,
    context: { company: '星河商贸', customers: ['林晓', '周宁'] },
  })
}
