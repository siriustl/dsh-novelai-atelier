/** 用已安装的官方 DSH 运行时和隔离 profile 启动最小宿主。只读桌面程序本身。 */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { listenLoopback } from './loopback.mjs'
import { novelaiFixture } from './novelai.mjs'

const [profileName, phase] = process.argv.slice(2)
const { DSH_HOME: home, NAI_SCOPE_HOST_MANIFEST: anchor } = process.env
assert.ok(process.versions.electron && home && anchor && profileName.startsWith('atelier-'))
assert.equal(process.env.NOVELAI_WORKBENCH_DIR, join(home, 'data'))
const sdk = createRequire(anchor)
const load = name => import(pathToFileURL(sdk.resolve('@deepseek-ai/' + name)).href)
const boot = await load('dsh-app-boot')
const { Context } = await load('cordis')
const { default: Loader, Group } = await load('cordis-plugin-loader')
const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
const profile = boot.loadProfile('dsh', profileName, anchor, home)
assert.deepEqual(profile.skippedBundles, [])
assert.deepEqual(boot.readProfileVersionExemptions(profile.dir), {})
const layer = profile.layers.find(row => row.packageName === pkg.name)
assert.ok(layer, '安装后未找到插件层')
const resolution = await boot.createRuntimeResolution({ installAnchor: anchor, profile, home })
const ctx = new Context()
const detachAgents = []
// 新版宿主将登记与 agent/created 通知分开。沿用旧宿主的单步登记接口。
async function registerAgent(agent, source = 'startup') {
  if (typeof ctx.agents.enter !== 'function') return ctx.agents.register(agent)
  detachAgents.push(ctx.agents.enter(agent))
  await ctx.agents.announce(agent, source)
}
const prefix = '/api/atelier-test'
const secret = randomBytes(32).toString('base64url')
const mount = async (name, config = {}) => {
  const mod = await load('dsh-' + name)
  await ctx.plugin(mod.default ?? mod, config).await()
}
try {
  ctx.baseUrl = pathToFileURL(profile.patchPath).href
  await ctx.plugin(boot.PluginPackages, { resolution })
  await ctx.plugin(Loader, { baseUrl: ctx.baseUrl })
  ctx.loader.builtins.group = Group
  ctx.provide('profileContext', { dir: profile.dir, installAnchor: anchor })
  await ctx.plugin((await load('dsh-session-data')).SessionDataService)
  await mount('session-projection')
  await mount('system-prompt')
  await mount('tools')
  await mount('tool-registry-native')
  await mount('agent')
  await mount('skill')
  await mount('host-webserver', { host: '127.0.0.1', port: 0 })
  await mount('client-connection')
  await mount('host-authentication-desktop', { readSecret: () => secret })
  await mount('storage')
  await mount('storage-json', { root: join(home, 'storage') })
  await mount('storage-domain', { backend: 'json' })
  // 使用原生调度器与存储，仅在会话接收处截取消息，避免唤醒真实模型。
  const { SessionPersistenceNotFoundError } = await load('dsh-session-persistence')
  const inbox = []
  const execution = Promise.withResolvers()
  let recipient
  ctx.provide('sessions', { flush: async session => session === recipient?.session })
  ctx.provide('sessionPersistence', {
    stat: async id => recipient?.session.id === id ? { header: { delegationDepth: 0 } } : undefined,
  })
  ctx.provide('sessionController', {
    async create({ sessionId }) {
      recipient = {
        id: sessionId, options: {},
        session: { id: sessionId, header: { delegationDepth: 0 } },
        inject() {},
        followup: message => inbox.push(message),
        whenIdle: () => execution.promise,
      }
    },
    async resolveAgent(id) {
      return recipient?.session.id === id ? { agent: recipient } : { error: new SessionPersistenceNotFoundError(id) }
    },
  })
  await mount('schedule')
  const rows = boot.prepareProfileEntries(ctx, layer.patches.flatMap(p => p.insert), ctx.baseUrl)
  const row = rows.find(r => r.id === pkg.name)
  assert.ok(row && !row.disabled)
  await ctx.loader.create({ ...row, config: { ...row.config, apiPrefix: prefix, outputDirectory: join(home, 'images') } })
  assert.ok(ctx.get('naiAtelier'), '宿主插件未激活')
  await mount('client-modules')
  const graph = ctx.clientModules.graph()
  const client = graph.entries.find(entry => entry.id === pkg.name)
  assert.ok(client, '客户端入口未被 DSH 发现')
  assert.deepEqual(client.inject, pkg.dsh.client.inject)
  const script = await fetch(new URL(client.url, ctx.webServer.getOrigin()))
  assert.ok(script.ok && (await script.text()).includes('window.__ModuleLoader__.load'), '工作台模块无法从官方模块服务获取')
  const cookie = 'dsh-desktop-session=' + secret
  const { peer } = ctx.connection.authentication.authenticate({ headers: { cookie } })
  assert.ok(ctx.webServer.collectIndexInjections(peer).some(item => item.name === '__NAI_ATELIER_API_PREFIX__' && item.value === prefix))
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(ctx.webServer.getOrigin() + prefix + '/api/' + path, {
      method, headers: { cookie, 'Content-Type': 'application/json', 'X-Workbench-Request': '1' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
    })
    const data = await response.json()
    assert.ok(response.ok, JSON.stringify(data))
    return data
  }
  const url = ctx.webServer.getOrigin() + prefix + '/api/bootstrap'
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await fetch(url, { headers: { cookie, origin: 'https://other.invalid' } })).status, 403)
  const state = await api('bootstrap?compact=true')
  assert.equal(state.dsh_schedule_available, true)
  const { createScope } = await load('dsh-scope')
  const agent = { id: 'atelier-owner', session: { id: 'atelier-owner' } }
  agent.ctx = createScope(ctx, agent).ctx
  await registerAgent(agent, phase === 'restart' ? 'resume' : 'startup')
  const tool = async (name, args, actor = agent) => {
    const result = (await ctx.tools.execute({
      calls: [{ id: randomBytes(8).toString('hex'), name, arguments: JSON.stringify(args) }],
      agent: actor, signal: AbortSignal.timeout(10000),
    })).results[0].result
    assert.equal(result.isError, false, JSON.stringify(result.content))
    return result.value
  }
  assert.deepEqual(ctx.tools.getAll().map(t => t.name), ['nai_use_tools'])
  // 官方 PTC 注册表对外只提供 run_code，内部从程序绑定调用按需入口。
  const ptcAgent = { id: 'atelier-ptc', session: { id: 'atelier-ptc' } }
  ptcAgent.ctx = createScope(ctx, ptcAgent).ctx
  const { PtcToolRegistry } = await load('dsh-tool-registry-ptc')
  let ptc
  await ptcAgent.ctx.inject(['tools', 'systemPrompt'], (ptcCtx) => {
    ptc = new PtcToolRegistry(ptcCtx, { name: 'run_code' })
    ptc.mountRoot()
  })
  await registerAgent(ptcAgent)
  const toggle = ptc.bindings(ptcAgent).find(t => t.name === 'nai_use_tools')
  const exec = { agent: ptcAgent, signal: AbortSignal.timeout(10000) }
  assert.equal((await toggle.execute({}, exec)).tool_count, 16)
  assert.deepEqual(ctx.tools.getAll(ptcAgent).map(t => t.name), ['run_code'])
  assert.ok(ptc.bindings(ptcAgent).some(t => t.name === 'nai_generate_image'))
  assert.equal((await toggle.execute({ enabled: false }, exec)).tool_count, 0)
  assert.deepEqual(ptc.bindings(ptcAgent).map(t => t.name), ['nai_use_tools'])
  const sharp = createRequire(join(layer.packageDir, 'package.json'))('sharp')
  const request = { prompt: 'lighthouse', v5_tier: 'medium', width: 512, height: 768, seed: 0 }
  if (phase === 'first') {
    assert.equal(ctx.tools.getAll(agent).length, 1)
    assert.equal((await tool('nai_use_tools', {})).tool_count, 16)
    await api('drafts', 'POST', { draft: { name: '隔离验收', request: { prompt: 'lighthouse' } } })
    const sunday = new Date(Date.now() + 3600000).toISOString().slice(11, 16)
    const saved = await api('schedules', 'POST', { title: '隔离验收', kind: 'weekly', weekdays: [0], time: sunday, timezone: 'UTC', instruction: 'lighthouse', active: false })
    assert.equal(saved.status, 'paused')
    assert.deepEqual(saved.weekdays, [7])
    const renamed = await api('schedules/' + saved.id, 'PUT', { title: '已改名', expected_updated_at: saved.updatedAt })
    assert.equal(renamed.scheduledAt, saved.scheduledAt)
    const once = await tool('nai_schedule_save', {
      title: '单次投递', kind: 'once', at: new Date(Date.now() + 1600).toISOString(),
      target: 'new_once', mode: 'fixed', request, endpoint: 'relay', count: 1,
    })
    const deadline = Date.now() + 12000
    let delivery
    do {
      await new Promise(resolve => setTimeout(resolve, 150))
      delivery = await tool('nai_schedule_save', { action: 'view', id: once.id })
    } while (delivery.task.status === 'active' && Date.now() < deadline)
    assert.equal(delivery.task.status, 'ended')
    assert.equal(delivery.task.executionActive, true)
    assert.equal((await tool('nai_schedule_save', { action: 'run', id: once.id })).pending, true)
    assert.equal(inbox.length, 1)
    assert.match(JSON.stringify(inbox[0]), /nai_generate_image/)
    assert.equal(delivery.history.records.length, 1)
    const receipt = delivery.history.records[0]
    assert.equal(receipt.messageId, inbox[0].id)
    assert.equal(receipt.targetSessionId, recipient.session.id)
    assert.equal(receipt.prompt, once.prompt)
    assert.match(receipt.prompt, /lighthouse/)
    assert.match(receipt.prompt, /endpoint="relay"/)
    assert.match(receipt.prompt, /v5_tier=medium.*size=512x768.*seed=0/)
    assert.ok(Date.parse(receipt.deliveredAt) >= Date.parse(once.scheduledAt))
    // 测试会话按收到的固定计划执行工具。默认接口指向无效路径，误用它将无法出图。
    recipient.ctx = createScope(ctx, recipient).ctx
    await registerAgent(recipient)
    assert.equal((await tool('nai_use_tools', {}, recipient)).tool_count, 16)
    const png = await sharp({ create: { width: 512, height: 768, channels: 3, background: '#446688' } }).png().toBuffer()
    const { server, calls } = novelaiFixture(png)
    const submissions = []
    server.on('request', req => {
      if (req.method === 'POST') submissions.push({ path: req.url, relayToken: req.headers.authorization === 'Bearer fixture-relay' })
    })
    const base = await listenLoopback(server)
    try {
      await api('settings', 'PUT', {
        nai_endpoints: [
          { id: 'other', name: '默认', base_url: base + '/unused', token: 'fixture-default' },
          { id: 'relay', name: '中转', base_url: base + '/v1', token: 'fixture-relay', assume_opus: true },
        ],
        nai_active_endpoint: 'other', retry_max_attempts: 1, proxy_url: '',
      })
      const image = await tool('nai_generate_image', { endpoint: 'relay', request }, recipient)
      assert.equal(image.status, 'generated')
      assert.equal(image.endpoint_id, 'relay')
      assert.deepEqual(submissions, [{ path: '/v1/ai/generate-image', relayToken: true }])
      assert.equal(calls[0].model, 'nai-diffusion-5-full-medium')
      assert.equal(calls[0].parameters.seed, 0)
      assert.equal(calls[0].parameters.steps, 14)
      assert.deepEqual(await readFile(image.artifact_paths[0]), png)
      const recovered = await tool('nai_image_info', { action: 'recover', source_path: image.record_path }, recipient)
      assert.equal(recovered.request.prompt, request.prompt)
      assert.equal(recovered.request.seed, 0)
      await tool('nai_use_tools', { enabled: false }, recipient)
    } finally {
      server.close()
      execution.resolve()
    }
    const completed = await tool('nai_schedule_save', { action: 'view', id: once.id })
    assert.equal(completed.task.executionActive, false)
    assert.equal(completed.history.records.length, 1)
    assert.equal(inbox.length, 1)
    const rescheduled = await tool('nai_schedule_save', {
      id: once.id, kind: 'once', at: new Date(Date.now() + 3600000).toISOString(), active: false,
    })
    assert.equal(rescheduled.status, 'paused')
    await tool('nai_schedule_save', { action: 'delete', id: once.id })
  }
  assert.equal(ctx.tools.getAll(agent).length, 17)
  assert.equal((await tool('nai_workbench_status', { info: true })).runtime_version, pkg.version)
  assert.equal((await tool('nai_quote', { offline: true, request: { prompt: 'lighthouse', seed: 42 } })).resolved_request.seed, 42)
  const gallery = await api('gallery?query=' + encodeURIComponent(request.prompt))
  assert.equal(gallery.total, 1)
  assert.equal(gallery.items[0].status, 'completed')
  assert.equal(gallery.items[0].assets.length, 1)
  const history = await tool('nai_gallery_read', { query: request.prompt })
  assert.deepEqual(history.items.map(item => item.id), [gallery.items[0].id])
  const source = join(home, 'input.png')
  await sharp({ create: { width: 128, height: 64, channels: 3, background: '#694374' } }).png().toFile(source)
  const prepared = await tool('nai_prepare_image', { image_path: source, width: 128, height: 128, mask_boxes: [[0, 0, 64, 64]] })
  assert.equal(prepared.network_used, false)
  assert.equal(prepared.artifact_paths.length, 2)
  assert.equal((await sharp(prepared.artifact_paths[0]).metadata()).height, 128)
  assert.equal((await tool('nai_draft', { action: 'read' })).request.prompt, 'lighthouse')
  const tasks = (await api('schedules')).tasks
  assert.equal(tasks.length, 1)
  assert.equal(tasks[0].status, 'paused')
  assert.equal(tasks[0].title, '已改名')
  assert.deepEqual(tasks[0].weekdays, [7])
  if (phase === 'restart') {
    assert.equal((await tool('nai_use_tools', { enabled: false })).tool_count, 0)
    assert.equal(ctx.tools.getAll(agent).length, 1)
  }
  console.log(JSON.stringify({ phase, pid: process.pid, dsh: boot.getDshRuntimeVersion(), plugin: pkg.version, passed: true }))
} finally {
  for (const detach of detachAgents.reverse()) detach()
  await ctx.fiber.dispose()
}
