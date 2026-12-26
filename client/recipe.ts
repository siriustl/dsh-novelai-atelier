import type { Rec } from './api.ts'
import { modelLabel, operationLabel } from './format.ts'

/** Human labels for request fields shown in the parameter panel. */
export const PARAM_LABELS: Record<string, string> = {
  operation: '操作', v5_tier: '生成档位', type: '类型', prefer_same_outfit: '同款服装', fidelity: '保真度',
  model: '模型', prompt: '提示词', negative_prompt: '负面提示词', width: '宽度', height: '高度',
  steps: '步数', scale: '引导（Scale）', seed: '种子', sampler: '采样器', noise_schedule: '噪声计划',
  cfg_rescale: 'CFG Rescale', quality_preset: '质量预设', negative_preset: '负面预设',
  variety_boost: '多样性增强', transparent_background: '透明背景', strength: '重绘强度', noise: '噪声',
  defry: '去噪强度（defry）', information_extracted: '信息提取量', tool: '导演工具', emotion: '目标表情',
  mask_mode: '遮罩通道', image_path: '源图路径', mask_path: '遮罩路径',
  normalize_vibe_strengths: '归一化 Vibe 强度', append_enhance_tags: '追加增强 tag', color_correct: '色彩校正',
  mode: '模式', characters: '角色槽', vibes: 'Vibe 参考', precise_references: 'Precise 参考图',
  extra_noise_seed: '额外噪声种子', params_version: '参数版本', req_params: '请求参数',
}

export function recipeDraft(job: Rec): Rec {
  return {
    name: '复用 ' + String(job.id).slice(0, 10), operation: String(job.operation ?? 'generate'),
    request: structuredClone(job.request ?? {}), library_refs: structuredClone(job.library_refs ?? []),
  }
}

export interface RecipeRow {
  label: string
  values: [string, string]
  changed: boolean
  prompt: boolean
}

// 只比较生成配方。递归对齐角色、参考图等按序排列的槽，忽略对象键的写入顺序。
export function compareRecipes(a: Rec, b: Rec): RecipeRow[] {
  const rows: RecipeRow[] = []
  const fields = (job: Rec) => ({ ...job.request, operation: job.operation })
  const visit = (left: Rec, right: Rec, prefix = '') => {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)])
    const known = Object.keys(PARAM_LABELS).filter((k) => keys.delete(k))
    for (const key of [...known, ...Array.from(keys).sort()]) {
      if (['max_anlas', 'max_total_anlas', 'output_subdir'].includes(key)) continue
      const x = left[key], y = right[key]
      const label = prefix + (Object.hasOwn(PARAM_LABELS, key) ? PARAM_LABELS[key] : key)
      if (Array.isArray(x) || Array.isArray(y)) {
        const count = Math.max(x?.length ?? 0, y?.length ?? 0)
        if (!count) continue
        if (['characters', 'precise_references', 'vibes'].includes(key)) {
          for (let i = 0; i < count; i++) visit(x?.[i] ?? {}, y?.[i] ?? {}, label + ' ' + (i + 1) + ' / ')
          continue
        }
      } else if (x && typeof x === 'object' || y && typeof y === 'object') {
        visit(x ?? {}, y ?? {}, label + ' / ')
        continue
      }
      if ((x == null || x === '') && (y == null || y === '')) continue
      const format = (v: unknown) => {
        if (v == null || v === '') return '—'
        if (key === 'model') return modelLabel(v)
        if (key === 'operation') return operationLabel(v)
        if (typeof v === 'boolean') return v ? '开' : '关'
        return typeof v === 'object' ? JSON.stringify(v) : String(v)
      }
      rows.push({ label, values: [format(x), format(y)], changed: JSON.stringify(x) !== JSON.stringify(y), prompt: key === 'prompt' || key === 'negative_prompt' })
    }
  }
  visit(fields(a), fields(b))
  return rows.sort((x, y) => Number(y.prompt) - Number(x.prompt))
}

/** 按逗号和换行定位首尾共有片段，中段原样保留权重、重复词与排序。 */
export function promptChange(value: string, other: string): [string, string, string] {
  const a = value.split(/([,\n]\s*)/u), b = other.split(/([,\n]\s*)/u)
  const limit = Math.min(a.length, b.length)
  let start = 0, end = 0
  while (start < limit && a[start] === b[start]) start++
  while (end < limit - start && a.at(-end - 1) === b.at(-end - 1)) end++
  return [a.slice(0, start).join(''), a.slice(start, a.length - end).join(''), a.slice(a.length - end).join('')]
}
