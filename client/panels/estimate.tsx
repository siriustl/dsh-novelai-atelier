import { R, h, Modal, ErrorBox, Spinner } from '../ui.tsx'
import { api, type Rec } from '../api.ts'
import { describeVariant } from '../variants.ts'
import { percentLabel } from '../../src/core/quota.ts'

/** 手动打开时固定当前参数。查看费用不触发草稿保存，也不提交生成。 */
export function Estimate({ batch, onClose }: { batch: Rec; onClose: () => void }): Rec {
  const r = R()
  const [quote, setQuote] = r.useState<Rec | null>(null)
  const [error, setError] = r.useState('')
  r.useEffect(() => {
    const controller = new AbortController()
    void api<Rec>('/quote-batch', 'POST', batch, undefined, controller.signal).then(setQuote)
      .catch((e) => { if (!controller.signal.aborted) setError((e as Error).message) })
    return () => controller.abort()
  }, [batch])
  const unit = quote?.endpoint?.free_mode === 'official' ? 'Anlas' : '点'
  const cost = (value: number | null) => value == null ? '未知' : value + ' ' + unit
  const rows: Rec[] = quote?.rows ?? []
  const v5 = rows.find((row) => row.v5)?.v5
  const notes = [...new Set([...(quote?.notes ?? []), ...rows.flatMap(row => row.warnings)])]
  return h(Modal, { title: '费用预估', onClose },
    ErrorBox({ error }),
    !quote && !error ? h('div', { className: 'nai-row', role: 'status' }, h(Spinner, null), '正在校验配方并读取接口额度…') : null,
    quote ? h('section', { className: 'nai-estimate' },
      h('h3', null, `${quote.count} 次生成 · 预计 ${cost(quote.estimated_anlas)}`),
      h('div', null, [quote.endpoint?.name, '余额 ' + cost(quote.balance),
        v5?.remaining_percent != null ? `V5 剩余 ${percentLabel(v5.remaining_percent)}` : ''].filter(Boolean).join(' · ')),
      v5 ? h('p', null, 'V5 另有额度限制。预计点数为 0 时仍可能消耗额度。') : null,
      rows.map((row, i) => h('div', { className: 'nai-estimate-row', key: i },
        h('span', null, batch.variants ? `第 ${i + 1} 组 · ${describeVariant(batch.variants[i])}` : `单次 × ${row.count}`),
        h('strong', null, cost(row.estimated_anlas)))),
      notes.length ? h('details', null, h('summary', null, '估算依据与提示'),
        h('ul', null, notes.map((note, i) => h('li', { key: i }, String(note))))) : null,
      h('small', null, '按查询时的免费资格估计全批。实际扣费和额度由接口结算，本次查询未提交任务。')) : null)
}
