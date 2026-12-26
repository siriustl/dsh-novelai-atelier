import type { Rec } from './api.ts'
import { R, h } from './ui.tsx'

const imageType = /^image\/(png|jpeg|webp)$/iu

/** 仅在当前投放区处理粘贴，不监听宿主窗口，也不主动读取剪贴板。 */
export function ImageDrop({ label, onImage, children, pngOnly }: {
  label: string; onImage: (file: File) => void; children: unknown; pngOnly?: boolean
}): Rec {
  const r = R()
  const [over, setOver] = r.useState(false)
  const [error, setError] = r.useState('')
  const accept = (event: Rec) => {
    const files = (event.clipboardData ?? event.dataTransfer).files as FileList
    if (!files.length) return
    event.preventDefault()
    event.stopPropagation()
    if (files.length !== 1 || !(pngOnly ? files[0]!.type === 'image/png' : imageType.test(files[0]!.type))) {
      setError(pngOnly ? '请选择一张 PNG 原图' : '一次请选择一张 PNG、JPEG 或 WebP 图片')
      return
    }
    setError('')
    onImage(files[0]!)
  }
  return h('div', {
    className: 'nai-image-drop', tabIndex: 0, role: 'group', 'aria-label': label, 'data-over': over,
    onPaste: accept,
    onDragOver: (e: Rec) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      setOver(true)
    },
    onDragLeave: (e: Rec) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) },
    onDrop: (e: Rec) => { setOver(false); accept(e) },
  },
  children,
  h('small', null, over ? '松开以使用图片' : pngOnly ? '也可拖入 PNG 原图' : '拖放图片，或点此区域后粘贴 · PNG / JPEG / WebP'),
  error ? h('span', { role: 'alert' }, error) : null)
}
