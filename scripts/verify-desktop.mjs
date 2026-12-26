/** 使用官方桌面端的 CLI、包管理器与两次独立 Electron 进程，始终在新建的 DSH_HOME 中验收。 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { desktopManifest } from './fixtures/desktop-runtime.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const archive = process.argv[2] ? resolve(process.argv[2]) : join(root, 'release', pkg.name + '-' + pkg.version + '.tgz')
const electron = process.env.NAI_PRESET_DESKTOP_EXECUTABLE
assert.ok(electron, '请设置 NAI_PRESET_DESKTOP_EXECUTABLE 指向官方桌面可执行文件')
const manifest = resolve(desktopManifest(electron))
const cli = join(dirname(manifest), 'node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js')
const probe = join(root, 'scripts/fixtures/desktop-host.mjs')
const parent = realpathSync(tmpdir())
const home = mkdtempSync(join(parent, 'nai-dsh-test-'))
const env = {
  ...process.env, ELECTRON_RUN_AS_NODE: '1', NAI_SCOPE_HOST_MANIFEST: manifest,
  DSH_HOME: home, DSH_AGENTS_HOME: join(home, 'agents'), NOVELAI_WORKBENCH_DIR: join(home, 'data'),
}
const run = (...args) => execFileSync(electron, ['--expose-internals', ...args], {
  env, stdio: 'inherit', cwd: home, timeout: 180000, windowsHide: true,
})
try {
  run(cli, 'plugin', '--profile', 'atelier-check', 'add', archive)
  run(probe, 'atelier-check', 'first')
  run(probe, 'atelier-check', 'restart')
} finally {
  const target = realpathSync(home)
  assert.ok(dirname(target) === parent && basename(target).startsWith('nai-dsh-test-') && target === home)
  console.log('清理本次隔离验收目录', target)
  rmSync(target, { recursive: true, force: true, maxRetries: 3 })
}
