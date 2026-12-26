import { h } from './ui.tsx'
import { Icon } from './icons.tsx'
import { PARAM_LABELS } from './recipe.ts'
import type { Rec } from './api.ts'

/** Full parameter inspector for a finished job: scalars in a kv grid, objects as JSON. */
export function ParamsView({ request }: { request: Rec }): Rec {
  const isEmptyContainer = (v: unknown): boolean =>
    v instanceof Object && (Array.isArray(v) ? v.length === 0 : Object.keys(v as Rec).length === 0)
  const present = (value: unknown): boolean => value != null && value !== '' && !isEmptyContainer(value)
  const entries: Array<[string, unknown]> = []
  for (const k of Object.keys(PARAM_LABELS)) if (k in request && present(request[k])) entries.push([k, request[k]])
  for (const k of Object.keys(request).sort()) if (!['max_anlas', 'max_total_anlas'].includes(k) && !PARAM_LABELS[k] && present(request[k])) entries.push([k, request[k]])
  if (!entries.length) return h('div', { className: 'nai-empty' }, '这条记录没有可展示的参数')
  const simple = entries.filter(([, v]) => !(v instanceof Object))
  const complex = entries.filter(([, v]) => v instanceof Object)
  return h('div', { className: 'nai-params' },
    simple.length ? h('div', { className: 'nai-kv' }, simple.map(([k, v]) => [
      h('span', { key: k + '#k', className: 'k' }, PARAM_LABELS[k] ?? k),
      h('span', { key: k + '#v', style: { wordBreak: 'break-all' } },
        typeof v === 'boolean' ? (v ? '开' : '关') : String(v)),
    ])) : null,
    complex.map(([k, v]) => {
      if (k === 'characters' && Array.isArray(v)) {
        return h('div', { key: k, style: { marginTop: 8 } },
          h('div', { style: { fontSize: 11, color: 'var(--nai-faint)', marginBottom: 4 } }, `角色槽（${v.length} 个）`),
          v.map((c: Rec, i: number) => h('div', {
            key: i,
            style: { background: 'var(--nai-bg)', border: '1px solid var(--nai-border)', borderRadius: 6, padding: '6px 8px', marginTop: 4 },
          },
            h('div', { style: { fontWeight: 'bold', fontSize: 11, marginBottom: 2, display: 'flex', alignItems: 'center', gap: 4 } },
              h(Icon, { name: 'users', size: 12 }),
              `角色 ${i + 1}${c['x'] != null || c['y'] != null ? ` (X: ${Math.round(Number(c['x'] ?? 0.5) * 100)}%, Y: ${Math.round(Number(c['y'] ?? 0.5) * 100)}%)` : ''}`),
            h('div', { style: { fontSize: 11, wordBreak: 'break-word', color: 'var(--nai-dim)' } }, String(c['prompt'] ?? '')),
            c['negative_prompt'] ? h('div', { style: { fontSize: 11, color: 'var(--nai-danger)', marginTop: 2, wordBreak: 'break-word' } }, '负面: ' + String(c['negative_prompt'])) : null,
          )),
        )
      }
      return h('div', { key: k, style: { marginTop: 8 } },
        h('div', { style: { fontSize: 11, color: 'var(--nai-faint)', marginBottom: 2 } },
          `${PARAM_LABELS[k] ?? k}（${Array.isArray(v) ? v.length : Object.keys(v as Rec).length} 项）`),
        h('pre', { className: 'nai-param-json' }, JSON.stringify(v, null, 2)),
      )
    }),
  )
}
