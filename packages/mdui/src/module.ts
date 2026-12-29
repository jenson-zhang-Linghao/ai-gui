import type { Application } from './core/router.js'

/** Module contract version, independent of the application and npm package versions. */
export const moduleRuntimeVersion = '1'

export interface MduiModule<Context, State> {
  readonly code: string
  readonly name: string
  readonly version: string
  readonly runtimeVersion: string
  createApp(context: Context): Application<State>
}

/** Validate an imported default export before calling any application factory. */
export function assertModule(value: unknown): asserts value is MduiModule<unknown, unknown> {
  if (!value || typeof value !== 'object') throw Error('MDUI 模块需要默认导出对象')
  const mod = value as Partial<MduiModule<unknown, unknown>>
  if (typeof mod.code !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(mod.code))
    throw Error('无效的 MDUI 模块 code')
  for (const key of ['name', 'version'] as const) {
    if (typeof mod[key] !== 'string' || !mod[key].trim()) throw Error('缺少 MDUI 模块 ' + key)
  }
  if (mod.runtimeVersion !== moduleRuntimeVersion)
    throw Error(`MDUI 模块 ${mod.code} 的 runtimeVersion 不兼容，模块为 ${mod.runtimeVersion}，宿主支持 ${moduleRuntimeVersion}`)
  if (typeof mod.createApp !== 'function') throw Error('MDUI 模块需要 createApp 函数')
}

export function defineModule<Context, State>(
  definition: Omit<MduiModule<Context, State>, 'runtimeVersion'>,
): MduiModule<Context, State> {
  const mod = { ...definition, runtimeVersion: moduleRuntimeVersion }
  assertModule(mod)
  return Object.freeze(mod)
}
