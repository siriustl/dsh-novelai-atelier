import { R, h, Modal, Button, ErrorBox } from '../ui.tsx'
import { api, type Rec } from '../api.ts'
import { ImageDrop } from '../image-drop.tsx'
import { ParamsView } from '../params-view.tsx'
import { operationLabel } from '../format.ts'
import type { WorkbenchState } from '../shell.tsx'

export function ImportPng({ state, onClose }: { state: WorkbenchState; onClose: () => void }): Rec {
  const r = R()
  const [reading, setReading] = r.useState(false)
  const [saving, setSaving] = r.useState(false)
  const [error, setError] = r.useState('')
  const [result, setResult] = r.useState<Rec | null>(null)
  const read = async (file: File) => {
    if (reading || saving) return
    setReading(true); setError(''); setResult(null)
    const data = new FormData()
    data.append('file', file)
    try {
      const parsed = await api<Rec>('/recover', 'POST', data)
      if (!parsed.ready_to_reuse && !parsed.request?.prompt) {
        setError('未读到可用的 NovelAI 提示词。请使用未压缩、未清洗元数据的 PNG 原图。')
        return
      }
      setResult({ ...parsed, name: file.name.replace(/\.png$/i, '') })
    } catch (e) { setError((e as Error).message) }
    finally { setReading(false) }
  }
  const create = async () => {
    if (!result || saving) return
    setSaving(true); setError('')
    const request = result.ready_to_reuse ? result.request : {
      prompt: result.request.prompt, negative_prompt: result.request.negative_prompt ?? '',
      quality_preset: 'none', negative_preset: 'none',
    }
    try {
      await api('/drafts', 'POST', { draft: { name: '导入 ' + result.name, operation: 'generate', request } })
      await state.refresh()
      onClose()
      state.go('create')
    } catch (e) { setError((e as Error).message); setSaving(false) }
  }
  return h(Modal, {
    title: '从 PNG 提取配方', onClose: () => { if (!saving) onClose() },
    footer: h('div', { className: 'modal-actions' },
      Button({ disabled: saving, onClick: onClose, kind: 'ghost' }, '取消'),
      result ? Button({ disabled: saving, kind: 'primary', onClick: () => void create() },
        result.ready_to_reuse ? '按配方新建草稿' : '仅用正负提示词新建文生图草稿') : null),
  },
  h('p', { className: 'nai-import-note' }, '仅读取本地 PNG 的文本与透明通道元数据。预览不会保存图片，也不会覆盖当前草稿。'),
  h(ImageDrop, { pngOnly: true, label: 'PNG 配方投放区', onImage: read },
    h('label', { className: 'nai-btn' }, reading ? '正在读取…' : '选择 PNG 原图',
      h('input', { type: 'file', accept: 'image/png', className: 'nai-file-input', disabled: reading || saving,
        onChange: (e: Rec) => {
          const file = e.target.files[0]
          e.target.value = ''
          if (file) void read(file)
        } }))),
  ErrorBox({ error }),
  result ? h('section', { className: 'nai-import-result' },
    h('strong', null, result.name, ' · ', operationLabel(result.operation) || '未知操作'),
    result.ready_to_reuse
      ? h('p', null, '配方已通过本地校验。提示词已包含预设内容，导入时会关闭额外预设。相同种子也可能生成不同画面。')
      : h('div', { className: 'nai-warn' }, '无法还原完整配方。仅可提取主提示词和负面提示词，底图、遮罩、角色槽与其他参数不会带入。',
        h('div', null, [...result.unknown_fields, ...result.unsupported_fields, ...(result.validation_errors ?? []).map((e: Rec) => e.message)].join('、'))),
    h(ParamsView, { request: result.request })) : null)
}
