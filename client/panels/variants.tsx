import { Button, ErrorBox, Field, Modal, R, Select, h } from '../ui.tsx'
import { axes, describeVariant, readVariants, seedModes, type Axis, type Plan } from '../variants.ts'
import { VARIANT_FIELDS } from '../../src/core/variants.ts'
import type { Rec } from '../api.ts'

interface Props {
  value: Plan | null
  medium: boolean
  seed?: number
  onClose: () => void
  onChange: (plan: Plan) => void
}

/** 只在点「应用」时交给生成页，取消或 Esc 不改变待提交的批次。 */
export function VariantsModal({ value, medium, seed, onClose, onChange }: Props): Rec {
  const r = R()
  const [axis, setAxis] = r.useState<Axis>(value?.axis ?? 'scale')
  const [texts, setTexts] = r.useState<Partial<Record<Axis, string>>>(value ? { [value.axis]: value.input } : {})
  const [mode, setMode] = r.useState(value?.seedMode ?? 'fixed')
  const input = texts[axis] ?? axes[axis].example
  let rows: Rec[] = []
  let error = ''
  try { rows = readVariants(axis, input, medium) } catch (e) { error = (e as Error).message }
  const explicit = rows.some((row) => 'seed' in row)
  const seedMode = explicit ? 'fixed' : mode
  const update = (text: string) => setTexts({ ...texts, [axis]: text })
  return h(Modal, {
    title: '参数对照', onClose,
    footer: h('div', { className: 'modal-actions' },
      Button({ kind: 'ghost', onClick: onClose }, '取消'),
      Button({ kind: 'primary', disabled: !!error, onClick: () => { onChange({ axis, input, rows, seedMode }); onClose() } },
        rows.length ? `应用 ${rows.length} 组` : '应用')),
  },
    h('div', { className: 'nai-variant-grid' },
      h('div', { className: 'nai-grid' },
        Field({ label: '对照参数' }, Select({
          value: axis, onChange: (v) => setAxis(v as Axis),
          options: Object.entries(axes).map(([value, { label }]) => ({ value, label })),
        })),
        Field({ label: '每行一组', hint: axes[axis].hint }, h('textarea', {
          value: input, rows: 5, spellCheck: false, onChange: (event: Rec) => update(event.target.value),
        })),
        axis === 'json' ? h('small', null, '可修改字段 ', VARIANT_FIELDS.join('、')) : null,
        Field({ label: '对照种子', hint: explicit ? '保留各行指定的种子。未指定的行共用基础种子。'
          : seedMode === 'fixed' ? `所有组共用${seed == null ? '同一个随机种子' : '种子 ' + seed}，便于观察参数的影响。`
          : '种子也会变化，构图可能不同。' }, Select({ value: seedMode, options: seedModes, onChange: setMode, disabled: explicit }))),
      h('section', { className: 'nai-variant-preview', 'aria-label': '对照预览' },
        h('strong', null, '批次预览'),
        ErrorBox({ error }),
        rows.map((row, i) => h('div', { key: i }, h('b', null, String(i + 1).padStart(2, '0')), describeVariant(row))),
        h('small', null, '应用后返回创作页。点击生成时，每组提交一次，分别计费。'))))
}
