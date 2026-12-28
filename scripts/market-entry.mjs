/** 用已打包的版本生成收录条目。此命令不访问 GitHub。 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const filename = `${pkg.name}-${pkg.version}.tgz`
const tarball = process.argv[2] ? resolve(process.argv[2]) : join(root, 'release', filename)
const packed = JSON.parse(execFileSync('tar', ['-xOf', tarball, 'package/package.json'], { encoding: 'utf8', windowsHide: true }))
for (const key of ['name', 'version', 'license', 'repository', 'dsh', 'engines', 'peerDependencies']) {
  assert.deepEqual(packed[key], pkg[key], `安装包中的 ${key} 已过期，请重新打包`)
}
const url = pkg.repository.url.replace(/\.git$/u, '')
const name = new URL(url).pathname.slice(1)
const entry = `url: ${url}
name: ${name}
category: vision
description:
  en: Generate and edit images with NovelAI in DSH chat, with reusable characters, artist mixes, scheduled generation, and an optional sidebar.
  zh: 在 DSH 对话中用 NovelAI 生图、改图和设置定时任务，可复用角色与画师组合，也可以在右侧工作台手动调整。
tarball: ${url}/releases/download/v${pkg.version}/${filename}
`
const directory = join(root, 'release', 'dsh-market', 'data', 'plugins')
await mkdir(directory, { recursive: true })
const path = join(directory, name.replace('/', '__') + '.yml')
await writeFile(path, entry)
console.log('已生成本地收录草稿，发布后再核对下载链接', path)
