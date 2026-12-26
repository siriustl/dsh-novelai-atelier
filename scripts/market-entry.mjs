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
for (const key of ['name', 'version', 'license', 'repository', 'dsh', 'peerDependencies']) {
  assert.deepEqual(packed[key], pkg[key], `安装包中的 ${key} 已过期，请重新打包`)
}
const url = pkg.repository.url.replace(/\.git$/u, '')
const name = new URL(url).pathname.slice(1)
const entry = `url: ${url}
name: ${name}
category: vision
description:
  en: Draw anime characters with NovelAI in DSH chat or the sidebar. Reuse characters and artist mixes, add reference images, edit selected areas, and schedule generations.
  zh: 在 DSH 会话或右栏用 NovelAI 画二次元角色，支持角色与画师资料库、精确参考、局部重绘和定时生图。
tarball: ${url}/releases/download/v${pkg.version}/${filename}
`
const directory = join(root, 'release', 'dsh-market', 'data', 'plugins')
await mkdir(directory, { recursive: true })
const path = join(directory, name.replace('/', '__') + '.yml')
await writeFile(path, entry)
console.log('已生成本地收录草稿，发布后再核对下载链接', path)
