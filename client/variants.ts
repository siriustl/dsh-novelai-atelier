import { checkVariantFields } from '../src/core/variants.ts'
import type { Rec } from './api.ts'

export const axes = {
  scale: { label: '引导强度', example: '5\n7\n9', hint: '0 到 10，可输入小数' },
  steps: { label: '步数', example: '16\n23\n28', hint: '1 到 50 的整数' },
  seed: { label: '种子', example: '101\n102\n103', hint: '0 到 4294967295 的整数' },
  prompt_suffix: { label: '追加提示词', example: 'blue sky, daylight\nsunset, warm light', hint: '每行作为一个整体追加到画面描述中' },
  json: { label: '自定义 JSON', example: '{}\n{"scale":7,"prompt_suffix":"sunset"}', hint: '每行一个 JSON 对象，用 {} 保留原始参数' },
} as const
export type Axis = keyof typeof axes
export type Plan = { axis: Axis; input: string; rows: Rec[]; seedMode: string }
export const seedModes = [{ value: 'fixed', label: '固定' }, { value: 'increment', label: '递增' }, { value: 'random', label: '随机' }]

export function readVariants(axis: Axis, input: string, medium: boolean): Rec[] {
  const rows: Rec[] = []
  for (const [index, raw] of input.split('\n').entries()) {
    const line = raw.trim()
    if (!line) continue
    const prefix = `第 ${index + 1} 行 · `
    let row: Rec
    if (axis === 'json') {
      try { row = JSON.parse(line) } catch { throw new Error(prefix + 'JSON 格式错误') }
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error(prefix + '需要一个 JSON 对象')
      try { checkVariantFields(row) } catch (error) { throw new Error(prefix + (error as Error).message) }
    } else row = { [axis]: axis === 'prompt_suffix' ? line : Number(line) }
    if (medium && ['steps', 'sampler', 'cfg_rescale', 'negative_preset'].some((k) => k in row))
      throw new Error(prefix + 'Medium 固定步数、采样器、CFG Rescale 和负面预设，请先切换至 High')
    for (const key of ['steps', 'scale', 'seed'] as const) {
      if (!(key in row)) continue
      const n = row[key]
      const valid = key === 'scale' ? typeof n === 'number' && n >= 0 && n <= 10
        : Number.isInteger(n) && (key === 'seed' ? n >= 0 && n <= 4294967295 : n >= 1 && n <= 50)
      if (!valid) throw new Error(prefix + axes[key].label + '应为 ' + axes[key].hint)
    }
    rows.push(row)
  }
  if (rows.length < 1 || rows.length > 50) throw new Error('请输入 1 到 50 组参数，每行一组')
  return rows
}

export function describeVariant(row: Rec): string {
  return Object.entries(row).map(([key, value]) =>
    `${Object.hasOwn(axes, key) ? axes[key as Axis].label : key} ${value}`).join(' · ') || '原始参数'
}
