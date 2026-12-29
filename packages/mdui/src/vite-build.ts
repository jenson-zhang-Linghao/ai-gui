import { isBuiltin } from 'node:module'
import { resolve } from 'node:path'
import type { Plugin, UserConfig } from 'vite'
import { moduleRuntimeVersion } from './module.js'

export type ModuleBuildOptions = {
  outDir?: string
  fileName?: string
  singleFile?: true
  /** Build just the Node module, without a Web entry. */
  aiOnly?: boolean
  /** Additional packages (including their subpaths) supplied by the host. */
  external?: string[]
}

export function moduleConfig(root: string, entry: string, options: ModuleBuildOptions): UserConfig {
  const { fileName = 'mdui.mjs', outDir = 'dist/ai', singleFile = true, external = [] } = options
  if (!singleFile) throw Error('MDUI 仅支持 singleFile: true')
  if (!/^[\w-][\w.-]*\.mjs$/.test(fileName)) throw Error('MDUI fileName 必须是 .mjs 文件名')
  const shared = ['@linghao-ai/mdui', 'react', 'react-dom', 'lucide-react', ...external]
  const supplied = (id: string) => isBuiltin(id) || shared.some(pkg => id === pkg || id.startsWith(pkg + '/'))
  const input = 'virtual:mdui-module'
  // defineModule comes from the host. Capture the producer's contract here so a
  // newer host cannot silently relabel an old bundle with its own version.
  const wrapper: Plugin = {
    name: 'mdui:entry',
    resolveId(id) {
      if (id === input) return '\0' + input
    },
    resolveDynamicImport(specifier) {
      if (typeof specifier !== 'string') this.error('MDUI 单文件构建需要可静态解析的动态导入路径')
    },
    load(id) {
      if (id === '\0' + input) return `
        import definition from ${JSON.stringify(resolve(root, entry))}
        import { assertModule } from '@linghao-ai/mdui'
        assertModule(definition)
        if (definition.runtimeVersion !== ${JSON.stringify(moduleRuntimeVersion)})
          throw Error('MDUI 模块构建时的 runtimeVersion 为 ${moduleRuntimeVersion}，当前为 ' + definition.runtimeVersion)
        export default definition
      `
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const files = Object.values(bundle)
        const chunk = files[0]
        if (files.length !== 1 || chunk.type !== 'chunk' || chunk.fileName !== fileName)
          this.error('MDUI 单文件构建不支持额外的 CSS、资源或代码分块')
        const missing = [...chunk.imports, ...chunk.dynamicImports].filter(id => !supplied(id))
        if (missing.length) this.error('MDUI 模块有未打包依赖，请检查 build.external：' + missing.join(', '))
      },
    },
  }
  return {
    publicDir: false, ssr: { noExternal: true },
    build: {
      ssr: true, target: 'node22', outDir, emptyOutDir: false, copyPublicDir: false, emitAssets: true,
      rollupOptions: {
        input, external: supplied, plugins: [wrapper],
        output: { format: 'es', entryFileNames: fileName, inlineDynamicImports: true },
      },
    },
  }
}
