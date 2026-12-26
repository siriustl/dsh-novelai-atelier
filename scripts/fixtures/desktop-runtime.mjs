import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

// 官方桌面运行时位于 dsh 子目录。普通 Node 只能判断 asar 文件自身是否存在。
export function desktopManifest(executable) {
  if (process.env.NAI_SCOPE_HOST_MANIFEST) return process.env.NAI_SCOPE_HOST_MANIFEST
  const resources = join(dirname(executable), 'resources')
  if (existsSync(join(resources, 'app.asar'))) return join(resources, 'app.asar', 'dsh', 'package.json')
  const runtime = join(resources, 'app', 'dsh', 'package.json')
  return existsSync(runtime) ? runtime : join(resources, 'app', 'package.json')
}
