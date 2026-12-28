import { createModels } from '@earendil-works/pi-ai'
import { deepseekProvider } from '@earendil-works/pi-ai/providers/deepseek'
import type { StreamFn } from '@earendil-works/pi-agent-core'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { homedir } from 'node:os'
import { parse } from 'smol-toml'

export type Config = { apiKey: string; model: string }
// Only use the text-model section. Never return the provider config to clients.
export function loadConfig(): Config {
  const dir = process.env.PPTGEN_CONFIG_DIR || resolve(homedir(), 'code/pptgen/config')
  const llm: Record<string, unknown> = {}
  for (const name of ['config.toml', 'config.local.toml']) {
    const path = resolve(dir, name)
    try {
      if (existsSync(path)) Object.assign(llm, parse(readFileSync(path, 'utf8')).llm)
    } catch {
      // TOML diagnostics can contain sensitive source lines.
      console.warn('无法读取 pptgen 的 ' + name)
    }
  }
  const official = llm.base_url === 'https://api.deepseek.com' || llm.base_url === 'https://api.deepseek.com/v1'
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim() ||
    (official && typeof llm.api_key === 'string' && llm.api_key.trim()) || ''
  // Share credentials with pptgen, but follow DeepSeek's current Flash alias.
  return { apiKey, model: 'deepseek-flash' }
}


const models = createModels()
models.setProvider(deepseekProvider())

export function deepseekModel(id: string) {
  const model = models.getModel('deepseek', id)
  if (!model || model.baseUrl !== 'https://api.deepseek.com') throw Error('未找到 Pi 的 DeepSeek 模型')
  return model
}

export const streamDeepseek: StreamFn = (model, context, options) =>
  models.streamSimple(model, context, {
    ...options, temperature: 0, maxTokens: 900, timeoutMs: 30000, maxRetries: 0,
    onPayload: payload => ({ ...payload as object, tool_choice: 'required' }),
  })
