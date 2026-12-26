/** 用相同字节、不同路径作对照。两组都经过完整的生成请求准备，不请求账户或提交任务。 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { encodePng } from '../src/core/png.ts'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareOperation } from '../src/core/operations.ts'
import assert from 'node:assert/strict'

const dir = await mkdtemp(join(tmpdir(), 'atelier-bench-'))
try {
  // 固定的渐变与细节纹理，避免依赖本地原图或下载样本。
  const width = 1536, height = 1024
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = (y * width + x) * 4
    rgba[at] = x / 6
    rgba[at + 1] = y / 4
    rgba[at + 2] = x * y % 251
    rgba[at + 3] = 255
  }
  const source = encodePng(width, height, rgba)
  const paths = await Promise.all(['actor', 'costume', 'style'].map(async (name) => {
    const path = join(dir, name + '.png')
    await writeFile(path, source)
    return path
  }))
  const prepare = (reuse) => prepareOperation({
    model: 'nai-diffusion-5-full', prompt: 'train station', seed: 42,
    precise_references: ['character', 'outfit', 'style'].map((type, i) => ({
      type, image_path: paths[reuse ? 0 : i], strength: 1 - i / 4,
    })),
  }, 'reference_generate')
  const control = await prepare(false)
  assert.deepEqual((await prepare(true)).payload, control.payload)
  const times = [[], []]
  for (let round = 0; round < 6; round++) {
    for (const group of round % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now()
      await prepare(Boolean(group))
      times[group].push(performance.now() - start)
    }
  }
  const [distinct, repeated] = times.map((samples) => {
    samples.sort((a, b) => a - b)
    return Math.round((samples[2] + samples[3]) / 2)
  })
  console.log(`V5 角色、服装、风格参考，6 轮中位数，载荷一致。不同路径 ${distinct} ms，同一路径 ${repeated} ms，耗时比 ${(distinct / repeated).toFixed(2)}×`)
} finally {
  await rm(dir, { recursive: true })
}
