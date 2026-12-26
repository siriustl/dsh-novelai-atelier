import type { Rec } from './api.ts'
import { R, h, Button, ErrorBox, Toggle } from './ui.tsx'
import { Icon } from './icons.tsx'
import { compareRecipes, promptChange, type RecipeRow } from './recipe.ts'
import { modelLabel, operationLabel } from './format.ts'

export interface Artwork {
  job: Rec
  src: string
  title: string
}

export interface ComparisonProps {
  pair: [Artwork, Artwork]
  onUse: (job: Rec) => void
  action: string
  busy?: boolean
}

function valueCell(row: RecipeRow, i: number) {
  const value = row.values[i]!
  if (!row.prompt || !row.changed) return value
  const [before, changed, after] = promptChange(value, row.values[1 - i]!)
  return [before, changed ? h('mark', null, changed) : null, after]
}

function RecipeTable({ pair }: { pair: Artwork[] }): Rec {
  const r = R()
  const [all, setAll] = r.useState(false)
  const rows = compareRecipes(pair[0]!.job, pair[1]!.job)
  const changed = rows.filter((row) => row.changed)
  return h('section', { className: 'nai-recipe', 'aria-label': '配方对照' },
    h('div', { className: 'nai-compare-tools' },
      h('strong', null, '配方差异', h('span', null, changed.length)),
      h(Toggle, { checked: all, label: '显示相同项', onChange: setAll })),
    h('div', { className: 'nai-recipe-list' },
      (all ? rows : changed).map((row) =>
        h('div', { key: row.label, className: 'nai-recipe-row', 'data-changed': row.changed },
          h('div', { className: 'nai-recipe-key' }, row.label),
          row.changed ? row.values.map((_, i) => h('div', { key: i, className: 'nai-recipe-value' },
            h('b', { className: 'nai-side' }, i ? 'B' : 'A'), h('div', null, valueCell(row, i))))
            : h('div', { className: 'nai-recipe-value' }, row.values[0]))),
      !rows.length || (!changed.length && !all) ? h('div', { className: 'nai-empty' }, rows.length ? '两份记录的生成参数一致' : '没有可比较的生成参数') : null))
}

function CompareStage({ pair, split }: { pair: Artwork[]; split: boolean }): Rec {
  const r = R()
  const [position, setPosition] = r.useState(50)
  const [failure, setFailure] = r.useState('')
  const [attempt, setAttempt] = r.useState(0)
  const [ratio, setRatio] = r.useState(1.5)
  // 单独裁剪两个图层，透明区域不会透出另一张图。两图均等比完整显示。
  return h('div', null,
    h('div', { className: 'nai-compare-stage', 'data-mode': split ? 'split' : 'wipe', style: {
      '--cut': position + '%', '--aspect': ratio,
    } },
    pair.map(({ src, title }, i) => h('div', { className: 'nai-compare-layer', key: i + ':' + attempt },
      h('img', {
        src, alt: (i ? 'B · ' : 'A · ') + title, draggable: false,
        onLoad: (event: Rec) => { if (!i) setRatio(event.target.naturalWidth / event.target.naturalHeight) },
        onError: () => setFailure((i ? 'B' : 'A') + ' 原图不可用'),
      }))),
    !split ? [
      h('div', { className: 'nai-cut-line', 'aria-hidden': true }, h('span', null, h(Icon, { name: 'previous', size: 14 }), h(Icon, { name: 'next', size: 14 }))),
      h('input', {
        type: 'range', min: 0, max: 100, value: position, 'aria-label': '画面对比分界线',
        'aria-valuetext': `左侧 A ${position}%，右侧 B ${100 - position}%`,
        onChange: (event: Rec) => setPosition(Number(event.target.value)),
        onDoubleClick: () => setPosition(50),
      }),
    ] : null),
    failure ? h('div', { role: 'alert', className: 'nai-row' }, ErrorBox({ error: failure }),
      Button({ small: true, onClick: () => { setFailure(''); setAttempt(attempt + 1) } }, '重试原图')) : null)
}

/** 只接收已选中的两份快照，画廊轮询不改变左右顺序。 */
export function Comparison({ pair, action, onUse, busy }: ComparisonProps): Rec {
  const r = R()
  const [split, setSplit] = r.useState(false)
  const [reverse, setReverse] = r.useState(false)
  const ordered = reverse ? [pair[1], pair[0]] : pair
  return h('div', { className: 'nai-compare' },
    h('div', { className: 'nai-compare-layout' },
      h('section', { className: 'nai-compare-view', 'aria-label': '画面对照' },
        h('div', { className: 'nai-compare-tools' },
          h('div', { className: 'nai-compare-modes' },
            Button({ small: true, icon: 'scan', 'aria-pressed': !split, onClick: () => setSplit(false) }, '滑动'),
            Button({ small: true, icon: 'columns', 'aria-pressed': split, onClick: () => setSplit(true) }, '并排')),
          Button({ small: true, kind: 'ghost', icon: 'swap', onClick: () => setReverse(!reverse) }, '交换位置')),
        h(CompareStage, { key: ordered.map((x) => x.job.id).join(':'), pair: ordered, split }),
        h('div', { className: 'nai-compare-sources' }, ordered.map(({ job, title }, i) =>
          h('div', { key: job.id, className: 'nai-compare-source' },
            h('div', null, h('b', { className: 'nai-side' }, i ? 'B' : 'A'), h('strong', { title }, title)),
            h('small', null, [modelLabel(job.request?.model) || operationLabel(job.operation), job.request?.seed != null ? 'Seed ' + job.request.seed : ''].filter(Boolean).join(' · ')),
            Button({ small: true, icon: 'plus', disabled: busy, onClick: () => onUse(job) }, `用 ${i ? 'B' : 'A'} ${action}`)))),
      ),
      h(RecipeTable, { pair: ordered })))
}
