/** 只加载本次打包的插件。使用真实 Cordis / DSH 工具注册表和临时工作台，图像服务仅监听随机回环端口。 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { novelaiFixture } from './fixtures/novelai.mjs'
import { listenLoopback } from './fixtures/loopback.mjs'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { createScope } from '@deepseek-ai/dsh-scope'

const root = fileURLToPath(new URL('../', import.meta.url))
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const readme = await readFile(join(root, 'README.md'), 'utf8')
const documentedTools = Array.from(readme.matchAll(/^\| `(nai_\w+)` \|/gm), match => match[1]).sort()
const tarball = process.argv[2] ? resolve(process.argv[2]) : join(root, 'release', pkg.name + '-' + pkg.version + '.tgz')
// 这里固定使用仓库 SDK 离线验证。官方桌面安装和冷启动由 verify:desktop 单独执行。
const host = createRequire(import.meta.url)
const sdk = createRequire(host.resolve('@deepseek-ai/dsh-tools'))
const load = (name) => import(pathToFileURL(sdk.resolve('@deepseek-ai/' + name)).href)
const [{ Context }, { default: ToolRegistry }, { default: SystemPrompt }] = await Promise.all(
  ['cordis', 'dsh-tools', 'dsh-system-prompt'].map(load))
const tmp = join(root, '.nai-verification')
await mkdir(tmp, { recursive: true })
const profile = await mkdtemp(join(tmp, 'profile-'))
process.env.NOVELAI_WORKBENCH_DIR = join(profile, 'store')
const output = join(profile, 'pictures')
const png = await sharp({ create: { width: 512, height: 512, channels: 3, background: '#41688f' } }).png().toBuffer()
let route
const fixture = novelaiFixture(png, (req, res) => route.handler(req, res))
const { server, calls } = fixture
let ctx, agent
async function mount(plugin) {
  ctx = new Context()
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(ToolRegistry, {})
  ctx.provide('connection', { requestRejection: () => undefined })
  ctx.provide('webServer', {
    register(spec) { route = spec; return () => { route = null } },
    tapIndex() { return () => {} },
  })
  agent = { id: 'probe-session' }
  agent.ctx = createScope(ctx, agent).ctx
  ctx.provide('agents', { list: () => [agent], get: id => id === agent.id ? agent : undefined })
  await ctx.plugin(plugin, { startWorker: false, outputDirectory: output, toolExposure: 'scoped', onDemandTools: true })
  assert.equal(route.path, '/api/nai')
  assert.deepEqual(ctx.tools.schemas().map(t => t.name), ['nai_use_tools'])
  if (!sequence) assert.equal((await tool('nai_use_tools', { enabled: true })).enabled, true)
  const tools = ctx.tools.schemas(agent).filter((t) => t.name.startsWith('nai_') && t.name !== 'nai_use_tools')
  assert.deepEqual(tools.map(t => t.name).sort(), documentedTools, '会话实际加载的工具与 README 工具表不一致')
  return ctx.get('naiAtelier').workbench
}

let sequence = 0
async function tool(name, args) {
  const signal = AbortSignal.timeout(10000), id = 'probe-' + ++sequence
  const result = await ctx.tools.execute({ callId: id, name, arguments: args, signal, agent })
  assert.equal(result.isError, false, JSON.stringify(result.content))
  return result.value
}
try {
  const dir = join(profile, 'node_modules', pkg.name)
  await mkdir(dir, { recursive: true })
  execFileSync('tar', ['-xzf', tarball, '-C', dir, '--strip-components=1'], { windowsHide: true })
  const installed = createRequire(join(profile, 'package.json'))
  const manifest = installed(pkg.name + '/package.json')
  for (const key of ['name', 'version', 'license', 'exports', 'dsh', 'engines', 'peerDependencies', 'dependencies']) {
    assert.deepEqual(manifest[key], pkg[key], '安装包的 ' + key + ' 与源码不一致')
  }
  for (const file of [manifest.dsh.bundle.patch, 'README.md', 'INSTALL.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'assets/guides/quickstart.md']) {
    assert.deepEqual(await readFile(join(dir, file)), await readFile(join(root, file)), '安装包中的文件已过期 ' + file)
  }
  const plugin = await import(pathToFileURL(installed.resolve(pkg.name + '/host')).href)
  assert.equal(plugin.VERSION, pkg.version)
  for (const entry of Object.values(pkg.exports)) {
    for (const path of typeof entry === 'string' ? [entry] : Object.values(entry)) await readFile(join(dir, path))
  }
  const wb = await mount(plugin)
  const base = await listenLoopback(server)
  async function api(path, method = 'GET', body) {
    const res = await fetch(base + '/api/nai/api/' + path, {
      method, body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
      headers: { 'content-type': 'application/json', 'X-Workbench-Request': '1', 'Idempotency-Key': 'fixture' },
    })
    const json = await res.json()
    assert.ok(res.ok, JSON.stringify(json))
    return json
  }

  // 未配置接口时也能在右栏和会话间改稿，不覆盖其他作品。
  const previous = await api('draft')
  const blank = await api('drafts', 'POST', { draft: { name: '露娜' } })
  const current = await tool('nai_draft', { action: 'read' })
  assert.equal(current.id, blank.id)
  const scene = {
    prompt: '1girl, solo, witch, silver hair, short hair, yellow eyes, smile',
    model: 'nai-diffusion-5-full', v5_tier: 'medium', width: 512, height: 768, seed: 24122401,
  }
  const updated = await tool('nai_draft', {
    action: 'update', draft_id: current.id, base_revision: current.revision, request: scene,
  })
  assert.equal(updated.validation.ok, true)
  const expression = scene.prompt.replace('smile', 'wink')
  await tool('nai_draft', {
    action: 'update', draft_id: current.id, base_revision: updated.draft.revision, prompt: expression,
  })
  const visible = await api('draft')
  assert.equal(visible.id, blank.id)
  for (const [key, value] of Object.entries({ ...scene, prompt: expression })) assert.equal(visible.request[key], value, key)
  assert.deepEqual(await tool('nai_draft', { action: 'read', draft_id: previous.id }), previous)

  await api('settings', 'PUT', { nai_endpoints: [{ name: '本机测试', base_url: base + '/v1', token: 'offline-test-only', enabled: true, assume_opus: true }], retry_max_attempts: 1, proxy_url: '' })
  assert.equal(wb.settings.target().baseUrl, base + '/v1')
  const [portrait, artistTemplate] = Array.from(readme.matchAll(/^```text\r?\n([\s\S]+?)\r?\n```/gm), match => match[1])
  assert.ok(portrait, 'README 缺少可直接粘贴的头像提示词')
  assert.doesNotMatch(portrait, /artist:/i)
  const request = { prompt: portrait, seed: 128, width: 512, height: 512 }
  const quote = await tool('nai_quote', { request, offline: true })
  assert.equal(quote.resolved_request.seed, 128)
  assert.equal(fixture.creditReads, 0)
  const preview = await api('quote-batch', 'POST', { request, variants: [{ steps: 23 }, { steps: 32 }] })
  assert.equal(preview.rows[0].estimated_anlas, 0)
  assert.ok(preview.rows[1].estimated_anlas > 0)
  assert.equal(preview.rows[0].v5.remaining_percent, 72)
  assert.equal(fixture.creditReads, 1)
  assert.equal(calls.length, 0)
  const image = await tool('nai_generate_image', request)
  assert.equal(image.status, 'generated')
  assert.equal(image.anlas_spent, null)
  const recovered = await tool('nai_image_info', { action: 'recover', source_path: image.record_path })
  assert.equal(recovered.request.prompt, request.prompt)
  const portraits = await api('gallery?query=' + encodeURIComponent('furina (genshin impact)'))
  assert.deepEqual(portraits.items.map(item => item.id), [image.gallery_job_id])
  const furina = await tool('nai_library_save', { kind: 'character', name: '芙宁娜', prompt: 'furina (genshin impact), genshin impact' })
  const casual = await tool('nai_library_save', { kind: 'branch', parent_id: furina.id, name: '便装', prompt: 'white beret, light blue sweater' })
  assert.equal((await tool('nai_library_read', { id: casual.id })).composed_prompt.prompt,
    'furina (genshin impact), genshin impact, white beret, light blue sweater')
  const byCharacter = await tool('nai_gallery_read', { character_id: furina.id })
  assert.deepEqual(byCharacter.items.map(item => item.id), [image.gallery_job_id])
  // 文档用占位符演示写法，实际混合时由资料库按保存顺序组装画师串。
  const artistA = await tool('nai_library_save', { kind: 'artist', name: 'A', prompt: 'artist:fixture a' })
  const artistB = await tool('nai_library_save', { kind: 'artist', name: 'B', prompt: 'artist:fixture b' })
  const blend = await tool('nai_library_save', {
    kind: 'blend', name: '画师组合', data: { artists: [{ id: artistA.id, weight: 1.2 }, { id: artistB.id, weight: 0.6 }] },
  })
  const mix = await tool('nai_library_read', { id: blend.id })
  assert.ok(artistTemplate, 'README 缺少画师混合示例')
  assert.equal(mix.composed_prompt.prompt, artistTemplate.replace('画师A', 'fixture a').replace('画师B', 'fixture b').replace(/\r?\n/g, ' '))
  const character = await tool('nai_library_save', { kind: 'character', name: '露娜', prompt: 'silver hair, short hair, yellow eyes, crescent moon pin' })
  const coat = await tool('nai_library_save', { kind: 'branch', name: '冬装', parent_id: character.id, prompt: 'navy blue coat, white scarf' })
  const outfit = await tool('nai_library_read', { id: coat.id })
  assert.match(outfit.composed_prompt.prompt, /silver hair/)
  assert.match(outfit.composed_prompt.prompt, /yellow eyes/)
  assert.match(outfit.composed_prompt.prompt, /white scarf/)
  const edit = await tool('nai_edit_image', { operation: 'img2img', request: { ...request, image_path: image.artifact_paths[0] } })
  assert.equal(edit.status, 'generated')
  assert.equal(calls[1].action, 'img2img')
  const body = { operation: 'generate', request, seed_mode: 'fixed', variants: [{ scale: 5 }, { scale: 7 }] }
  const { jobs } = await api('jobs', 'POST', body)
  const repeat = await api('jobs', 'POST', body)
  assert.deepEqual(repeat.jobs.map(j => j.id), jobs.map(j => j.id))
  await wb.worker.tick()
  await ctx.fiber.dispose()
  assert.equal(route, null)
  const restored = await mount(plugin)
  assert.equal((await tool('nai_library_read', { id: coat.id })).composed_prompt.prompt, outfit.composed_prompt.prompt)
  await restored.worker.tick()
  const gallery = await api('gallery?query=' + jobs[0].batch_id)
  assert.equal(gallery.total, 2)
  const history = await tool('nai_gallery_read', { query: jobs[0].batch_id })
  assert.deepEqual(history.items.map(j => j.id), gallery.items.map(j => j.id))
  assert.ok(history.items.every(j => !('request' in j)))
  assert.ok(gallery.items.every(j => j.status === 'completed' && j.assets.length === 1))
  assert.deepEqual(calls.slice(2).map(c => [c.parameters.scale, c.parameters.seed]), [[5, 128], [7, 128]])
  assert.equal(calls.length, 4)
  console.log('安装包验收通过 · 许可与文档、工具注册、共享草稿、离线校验、模拟出图、画师混合、角色分支继承、配方恢复、幂等提交、重挂载续跑、画廊查询')
} finally {
  await ctx?.fiber.dispose()
  server.close()
  await rm(profile, { recursive: true, force: true })
}
