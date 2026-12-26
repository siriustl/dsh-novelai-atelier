/** NovelAI Atelier host entry. */
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Workbench, workbenchDirectory, VERSION } from './workbench/app.ts'
import { registerOnDemandTools } from './bootstrap.ts'
import { registerTools } from './tools.ts'
import { createApiHandler, type WebPeer } from './workbench/web.ts'
import type { DshScheduleService } from './workbench/dshSchedule.ts'
import { registerPromptingSkill, type ToolExposure } from './runtime.ts'
import { scopeOf } from '@deepseek-ai/dsh-scope'
import type { Rec } from './workbench/store.ts'

export const name = 'dsh-novelai-atelier'
export const inject: string[] = []

declare module '@deepseek-ai/cordis' {
  interface Events {
    'webserver/index-inject'(table: Rec[], peer: WebPeer): void
  }
}

export interface Config {
  token: string
  outputDirectory: string
  proxyUrl: string
  startWorker: boolean
  apiPrefix: string
  toolExposure?: ToolExposure
  onDemandTools?: boolean
}

export const Config: Schema<Config> = Schema.object({
  token: Schema.string().role('secret').default('').description('NovelAI 令牌；留空使用工作台保存的令牌'),
  outputDirectory: Schema.string().default('').description('图片输出目录；留空使用工作台设置'),
  proxyUrl: Schema.string().default('').description('HTTP(S) 或 SOCKS5 代理地址，留空使用工作台设置'),
  startWorker: Schema.boolean().default(true).description('启动常驻任务队列'),
  apiPrefix: Schema.string().default('/api/nai').description('工作台 API 路由前缀'),
  toolExposure: Schema.union(['global', 'scoped']).default('global').description('完整工具曝光：global全局；scoped仅NAI模式或当前已启用会话'),
  onDemandTools: Schema.boolean().default(false).description('常规会话仅加载NAI入口，按需启用当前会话的完整工具'),
})

interface WebServerLike {
  register(route: { kind: 'prefix'; path: string; auth: 'required'; handler: (req: IncomingMessage, res: ServerResponse, peer?: WebPeer) => Promise<void> }): () => void
  collectIndexInjections?: (peer: WebPeer) => unknown[]
  tapIndex(transform: (html: string) => string): () => void
}

export function validateApiPrefix(value: string): string {
  const prefix = (value || '/api/nai').replace(/\/+$/u, '')
  if (!/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/u.test(prefix) || prefix === '/api') {
    throw new Error('API prefix must be a distinct absolute path, for example /api/nai')
  }
  return prefix
}

export function apply(ctx: Context, config: Config): void {
  if (scopeOf(ctx) !== undefined) throw new Error('dsh-novelai-atelier must be mounted on the host; use dsh-novelai-atelier/agent inside presets')
  const prefix = validateApiPrefix(config.apiPrefix)
  const logger = ctx.logger('dsh-novelai-atelier')
  const dataDir = workbenchDirectory()
  const wb = new Workbench(dataDir)
  const token = config.token.trim()
  if (token) {
    if (!token.startsWith('pst-') || /\s/u.test(token)) throw new Error('Invalid NovelAI token')
    wb.pluginToken = token
  }
  const overrides: Rec = {}
  if (config.outputDirectory.trim()) overrides['output_directory'] = config.outputDirectory.trim()
  if (config.proxyUrl.trim()) overrides['proxy_url'] = config.proxyUrl.trim()
  if (Object.keys(overrides).length) wb.settings.save(overrides)

  ctx.inject(['schedule'], (schedCtx) => schedCtx.effect(() => {
    const schedule = schedCtx.get('schedule') as unknown as Partial<DshScheduleService> | undefined
    const ready = typeof schedule?.create === 'function' && typeof schedule?.list === 'function' && typeof schedule?.edit === 'function'
    wb.setDshSchedule(ready ? schedule as DshScheduleService : null)
    return () => wb.setDshSchedule(null)
  }, 'dsh-novelai-atelier schedule bridge'))

  const toolExposure = config.toolExposure ?? 'global'
  const onDemandTools = toolExposure === 'scoped' && config.onDemandTools === true
  ctx.provide('naiAtelier', { workbench: wb, toolExposure, onDemandTools })
  if (toolExposure === 'global') {
    ctx.inject(['tools'], (toolsCtx) => { registerTools(toolsCtx, wb) })
    registerPromptingSkill(ctx)
  } else if (onDemandTools) {
    ctx.inject(['tools', 'agents'], async (toolsCtx) => { await registerOnDemandTools(toolsCtx, wb) })
  }

  ctx.inject(['webServer', 'connection'], (webCtx) => webCtx.effect(() => {
    const webServer = webCtx.get('webServer') as WebServerLike
    const connection = webCtx.get('connection') as { requestRejection?(req: IncomingMessage): 401 | 403 | undefined }
    // 新版 WebServer 先检查来源与身份，再将 Peer 交给路由。工作台只对所有者开放。
    const handle = createApiHandler({
      workbench: wb,
      async checkRequest(req, peer) {
        if (peer) return peer.principal.kind === 'owner'
        return typeof connection.requestRejection === 'function' && connection.requestRejection(req) === undefined
      },
    })
    const routeDispose = webServer.register({
      kind: 'prefix', path: prefix, auth: 'required',
      async handler(req, res, peer) { await handle(req, res, prefix, peer) },
    })
    // 官方桌面壳通过启动消息读取结构化注入，不经过 HTML 字符串变换。
    const indexDispose = webServer.collectIndexInjections
      ? webCtx.on('webserver/index-inject', (table: Rec[]) => {
        table.push({ kind: 'global', name: '__NAI_ATELIER_API_PREFIX__', value: prefix })
      })
      : webServer.tapIndex((html) => html.replace('</head>', `<script>window.__NAI_ATELIER_API_PREFIX__=${JSON.stringify(prefix)};</script></head>`))
    logger.info('Workbench API: %s/api/* (v%s)', prefix, VERSION)
    return () => { indexDispose(); routeDispose() }
  }, 'dsh-novelai-atelier web routes'))

  // Queue lifetime is independent of optional Web/LLM services; dependencies
  // attach when available without stopping image tools or rebuilding the store.
  ctx.effect(() => {
    if (config.startWorker) wb.start()
    return () => wb.stop()
  }, 'dsh-novelai-atelier worker')
}

export { Workbench, VERSION }
