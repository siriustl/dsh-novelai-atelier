/** Settings: NovelAI endpoints, output dir, proxy, retries, whole-library backup. */
import type { WorkbenchState } from '../shell.tsx'
import { R, h, Button, Card, Field, ErrorBox, OkBox, Select } from '../ui.tsx'
import { api, API_BASE, saveBlob, type Rec } from '../api.ts'
import { Icon } from '../icons.tsx'
import { CreditDetails } from '../credits.tsx'

/** Same host rule the backend uses; kept local so the client bundle stays Node-free. */
function officialHost(value: string): boolean {
  try { return /(^|\.)novelai\.net$/u.test(new URL(value).hostname) } catch { return false }
}

export function SettingsPanel({ state }: { state: WorkbenchState }): Rec {
  const r = R()
  const settings = state.settings!
  const [error, setError] = r.useState<string | null>(null)
  const [okMsg, setOkMsg] = r.useState<string | null>(null)
  const [probes, setProbes] = r.useState<Rec>({})
  const [busy, setBusy] = r.useState('')
  const [restorePreview, setRestorePreview] = r.useState<Rec | null>(null)
  const [restoreFile, setRestoreFile] = r.useState<File | null>(null)
  const [withCredentials, setWithCredentials] = r.useState(false)
  const [editingId, setEditingId] = r.useState<string | null>(null)
  const [draft, setDraft] = r.useState<Rec | null>(null)
  const saveTail = r.useRef<Promise<unknown>>(Promise.resolve())
  const saveVersion = r.useRef(0)
  r.useEffect(() => state.guardNavigation?.(async () => (await saveTail.current) !== false), [state.guardNavigation])

  const endpoints = (settings['nai_endpoints'] ?? []) as Rec[]

  const save = (patch: Rec, message: string): Promise<boolean> => {
    const version = ++saveVersion.current
    const captured = structuredClone(patch)
    setBusy('save'); setError(null); setOkMsg(null)
    const work = saveTail.current.then(async () => {
      try {
        await api('/settings', 'PUT', captured)
        await state.refresh()
        if (patch.nai_endpoints) setProbes({})
        if (version === saveVersion.current) setOkMsg(message)
        return true
      } catch (e) { setError((e as Error).message); return false }
      finally { if (version === saveVersion.current) setBusy('') }
    })
    saveTail.current = work
    return work
  }
  const testEndpoint = async (id: string): Promise<void> => {
    setBusy('nai:' + id); setError(null); setOkMsg(null)
    setProbes((current) => ({ ...current, [id]: undefined }))
    try {
      const result = await api<Rec>('/settings/test', 'POST', { target: 'nai', endpoint_id: id })
      setProbes((current) => ({ ...current, [id]: { credits: result['credits'] as Rec, allowance: (result['allowance'] ?? null) as Rec | null } }))
      setOkMsg(`接口「${String(endpoints.find((item) => item['id'] === id)?.['name'] ?? id)}」连接正常`)
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const mutateEndpoints = (change: (list: Rec[]) => void, message: string): void => {
    const list = structuredClone(endpoints)
    change(list)
    void save({ nai_endpoints: list }, message)
  }
  const beginEdit = (item: Rec | null): void => {
    setEditingId(item ? String(item['id']) : 'new')
    setDraft(item ? {
      id: item['id'], name: item['name'], base_url: item['base_url'], token: '',
      enabled: item['enabled'] !== false, v5_share: Number(item['v5_share'] ?? 1),
      assume_opus: item['assume_opus'] === true, quota_kind: String(item['quota_kind'] ?? 'none'),
      quota_url: String(item['quota_url'] ?? ''), quota_token: '',
      subscription_note: String(item['subscription_note'] ?? ''), subscription_expires: String(item['subscription_expires'] ?? ''),
    } : {
      name: '', base_url: 'https://image.novelai.net', token: '', enabled: true,
      v5_share: 1, assume_opus: false, quota_kind: 'none', quota_url: '', quota_token: '',
      subscription_note: '', subscription_expires: '',
    })
  }
  const submitEdit = (): void => {
    if (!draft) return
    const name = String(draft['name'] ?? '').trim()
    const base = String(draft['base_url'] ?? '').trim()
    if (!name || !base) { setError('接口名称和 API 地址都需要填写'); return }
    const next = structuredClone(endpoints)
    if (editingId === 'new') next.push({ ...draft })
    else {
      const index = next.findIndex((item) => item['id'] === editingId)
      if (index < 0) { setError('这个接口已不在列表里，请刷新后重试'); return }
      next[index] = { ...next[index], ...draft }
    }
    void save({ nai_endpoints: next }, '已保存接口配置').then((saved) => {
      if (!saved) return
      setEditingId(null); setDraft(null)
    })
  }
  const endpointRows = (): Rec[] => endpoints.map((item, index) => {
    const id = String(item['id'])
    const probe = probes[id] as { credits?: Rec; allowance?: Rec | null } | undefined
    const credits = probe?.credits
    const freeMode = String(item['free_mode'] ?? 'none')
    const freeLabel = item['official'] ? '官方判定' : freeMode === 'opus' ? '小图免费' : '按量计费'
    const share = Number(item['v5_share'] ?? 1)
    const quotaKind = String(item['quota_kind'] ?? 'none')
    const subNote = String(item['subscription_note'] ?? '').trim()
    const subStatus = credits ? h(CreditDetails, { endpoint: item, credits, allowance: probe?.allowance }) : null
    return h('div', { key: id, style: { border: '1px solid var(--nai-border, #2a2a35)', borderRadius: 8, padding: 10, marginBottom: 8 } },
      h('div', { className: 'nai-row', style: { gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
        h('input', {
          type: 'checkbox', checked: item['enabled'] === true, title: '启用此接口',
          onChange: () => mutateEndpoints((list) => { list[index]!['enabled'] = item['enabled'] !== true }, '已更新接口启用状态'),
        }),
        h('strong', { style: { textDecoration: item['enabled'] === true ? 'none' : 'line-through' } }, String(item['name'])),
        item['active'] ? h('span', { className: 'nai-pill ok' }, 'Agent 默认') : null,
        h('span', { className: 'nai-pill' }, item['official'] ? '官方' : '非官方'),
        h('span', { className: 'nai-pill' }, freeLabel),
        h('span', { style: { flex: 1 } }),
        Button({ small: true, ghost: true, disabled: busy !== '', onClick: () => void testEndpoint(id) }, busy === 'nai:' + id ? '查询中…' : '查额度'),
        item['active'] ? null : Button({ small: true, ghost: true, disabled: busy !== '', onClick: () => void save({ nai_active_endpoint: id }, '已设为 Agent 默认接口') }, '设为默认'),
        Button({ small: true, ghost: true, disabled: busy !== '' || index === 0, onClick: () => mutateEndpoints((list) => { [list[index - 1], list[index]] = [list[index]!, list[index - 1]!] }, '已调整优先级') }, '↑'),
        Button({ small: true, ghost: true, disabled: busy !== '' || index === endpoints.length - 1, onClick: () => mutateEndpoints((list) => { [list[index], list[index + 1]] = [list[index + 1]!, list[index]!] }, '已调整优先级') }, '↓'),
        Button({ small: true, ghost: true, onClick: () => beginEdit(item) }, '编辑'),
        Button({
          small: true, ghost: true, kind: 'danger', disabled: busy !== '' || endpoints.length <= 1,
          onClick: () => {
            const label = String(item['name'])
            if (!confirm(`删除接口「${label}」？${item['active'] ? '它当前是 Agent 默认接口，删除后会改用列表里第一条启用的接口。' : ''}此操作不可撤销。`)) return
            mutateEndpoints((list) => { list.splice(index, 1) }, '已删除接口')
          },
        }, '删除'),
      ),
      h('div', { className: 'nai-row', style: { gap: 10, marginTop: 4, color: 'var(--nai-faint)', fontSize: 12, flexWrap: 'wrap' } },
        h('span', null, String(item['base_url'])),
        h('span', null, item['token_configured'] ? `令牌 ${String(item['token_hint'] ?? '')}` : '未配置令牌'),
        share > 1 ? h('span', null, `拼车 ${share} 人`) : null,
        quotaKind !== 'none' ? h('span', null, '扩展额度查询：自定义') : null,
        !item['official'] && subNote ? h('span', null, `备注：${subNote}`) : null,
        !item['official'] && item['subscription_expires'] ? h('span', null, `到期备注：${String(item['subscription_expires'])}`) : null,
      ),
      subStatus,
    )
  })
  const endpointEditor = (): Rec | null => {
    if (!draft) return null
    const quotaKind = String(draft['quota_kind'] ?? 'none')
    const draftOfficial = officialHost(String(draft['base_url'] ?? ''))
    return h('div', { style: { border: '1px solid var(--nai-border, #2a2a35)', borderRadius: 8, padding: 10 } },
      h('div', { className: 'nai-grid', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' } },
        Field({ label: '名称' }, h('input', { value: String(draft['name'] ?? ''), placeholder: '例如：中转接口', onInput: (e: Rec) => setDraft({ ...draft, name: (e.target as HTMLInputElement).value }) })),
        Field({ label: 'API 地址' }, h('input', { value: String(draft['base_url'] ?? ''), placeholder: 'https://image.novelai.net 或 https://api.example.com/v1', onInput: (e: Rec) => setDraft({ ...draft, base_url: (e.target as HTMLInputElement).value }) })),
        Field({ label: '令牌（留空表示不修改）', hint: '工作台在本机以明文保存接口令牌。' }, h('input', { type: 'password', value: String(draft['token'] ?? ''), placeholder: 'pst-… 或中转 key', autoComplete: 'off', onInput: (e: Rec) => setDraft({ ...draft, token: (e.target as HTMLInputElement).value }) })),
        Field({ label: '拼车人数 N（V5 额度按 1/N 估算）' }, h('input', { type: 'number', min: 1, max: 64, step: 1, value: Number(draft['v5_share'] ?? 1), onInput: (e: Rec) => setDraft({ ...draft, v5_share: Number((e.target as HTMLInputElement).value) }) })),
        Field({ label: '扩展站点额度查询（可选）', hint: '若该接口 /user/subscription 已直接返回 V5 百分比与到期日，保持「自动」即可，无需额外配置。' }, Select({
          value: quotaKind === 'none' ? 'none' : 'custom',
          onChange: (value) => setDraft({ ...draft, quota_kind: value, quota_url: value === 'none' ? '' : String(draft['quota_url'] ?? '') }),
          options: [{ value: 'none', label: '自动（直接读取接口 /user/subscription）' }, { value: 'custom', label: '自定义查询地址' }],
        })),
        quotaKind !== 'none'
          ? Field({ label: '站点额度查询地址', hint: '返回 JSON，需包含 allocation.available_images 与 capacity_images。' },
            h('input', { value: String(draft['quota_url'] ?? ''), placeholder: 'https://api.example.com/api/v1/novelai/v5-energy-policy', onInput: (e: Rec) => setDraft({ ...draft, quota_url: (e.target as HTMLInputElement).value }) }))
          : null,
        quotaKind !== 'none'
          ? Field({ label: '站点登录令牌（会过期）' }, h('input', { type: 'password', value: String(draft['quota_token'] ?? ''), placeholder: '留空表示不修改', autoComplete: 'off', onInput: (e: Rec) => setDraft({ ...draft, quota_token: (e.target as HTMLInputElement).value }) }))
          : null,
        !draftOfficial ? Field({ label: '订阅备注（可选，接口未返回时展示）' }, h('input', { value: String(draft['subscription_note'] ?? ''), placeholder: '例如：Opus 拼车 · 4 人', onInput: (e: Rec) => setDraft({ ...draft, subscription_note: (e.target as HTMLInputElement).value }) })) : null,
        !draftOfficial ? Field({ label: '订阅到期备忘（可选，接口未返回时展示）' }, h('input', { value: String(draft['subscription_expires'] ?? ''), placeholder: 'YYYY-MM-DD', onInput: (e: Rec) => setDraft({ ...draft, subscription_expires: (e.target as HTMLInputElement).value }) })) : null,
      ),
      !draftOfficial ? h('label', { className: 'nai-row', style: { gap: 6, marginTop: 6, fontSize: 12, cursor: 'pointer' } },
        h('input', { type: 'checkbox', checked: draft['assume_opus'] === true, onChange: (e: Rec) => setDraft({ ...draft, assume_opus: (e.target as HTMLInputElement).checked }) }),
        '该接口小图免费（类 Opus：≤1MP、≤28 步；V5 仍由接口自己的额度池结算）') : null,
      h('div', { className: 'nai-row', style: { marginTop: 8 } },
        Button({ kind: 'primary', small: true, onClick: submitEdit }, '保存接口'),
        Button({ ghost: true, small: true, onClick: () => { setEditingId(null); setDraft(null) } }, '取消'),
      ),
    )
  }

  const exportBackup = async (): Promise<void> => {
    setBusy('backup-export'); setError(null); setOkMsg(null)
    try {
      const res = await fetch(API_BASE + '/backups/export' + (withCredentials ? '' : '?credentials=omit'), { headers: { 'X-Workbench-Request': '1' } })
      if (!res.ok) throw new Error(await res.text() || `HTTP ${res.status}`)
      const blob = await res.blob()
      const name = res.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/u)?.[1]
        ?? `atelier-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/gu, '-')}.zip`
      saveBlob(blob, name)
      setOkMsg(withCredentials ? '迁移备份已导出，请妥善保管接口令牌' : '备份已导出，未包含接口配置')
      setWithCredentials(false)
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const pickRestore = async (file: File): Promise<void> => {
    setBusy('backup-preview'); setError(null); setOkMsg(null); setRestorePreview(null); setRestoreFile(null)
    try {
      const data = new FormData()
      data.append('file', file)
      setRestorePreview(await api<Rec>('/backups/preview', 'POST', data))
      setRestoreFile(file)
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const runRestore = async (): Promise<void> => {
    if (!restoreFile) return
    setBusy('backup-restore'); setError(null)
    try {
      const data = new FormData()
      data.append('file', restoreFile)
      const result = await api<Rec>('/backups/restore', 'POST', data)
      setRestorePreview(null); setRestoreFile(null)
      setProbes({})
      setOkMsg(`恢复完成，上一份备份位于 ${String(result['previous_backup'] ?? '-')}。队列已暂停，请在创作页核对后恢复。`)
      await state.refresh()
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }

  return h('div', null,
    ErrorBox({ error }),
    OkBox({ text: okMsg }),
    Card({ title: 'NovelAI 接口' },
      h('p', { style: { margin: '0 0 8px', color: 'var(--nai-faint)', fontSize: 12 } },
        '生成使用标有「Agent 默认」的接口。也可用 endpoint 指定接口。请求失败时不会自动切换。'),
      ...endpointRows(),
      endpointEditor(),
      h('div', { className: 'nai-row', style: { marginTop: 8 } },
        Button({ icon: 'plus', ghost: true, onClick: () => beginEdit(null), disabled: busy !== '' || endpoints.length >= 20 }, '添加接口'),
      ),
    ),
    Card({ title: '输出与网络' },
      h('div', { className: 'nai-grid', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' } },
        Field({ label: '图片输出目录（绝对路径）' },
          h('input', {
            key: `out:${String(settings['output_directory'] ?? '')}`,
            defaultValue: String(settings['output_directory'] ?? ''),
            onBlur: (e: Rec) => {
              const value = (e.target as HTMLInputElement).value
              if (value !== String(settings['output_directory'] ?? '')) void save({ output_directory: value }, '已保存输出目录')
            },
          })),
        Field({ label: '代理地址（可选，所有接口共用）', hint: '支持 HTTP、HTTPS 和 SOCKS5，例如 socks5://127.0.0.1:1080' },
          h('input', {
            key: `proxy:${String(settings['proxy_url'] ?? '')}`,
            defaultValue: String(settings['proxy_url'] ?? ''),
            onBlur: (e: Rec) => {
              const value = (e.target as HTMLInputElement).value
              if (value !== String(settings['proxy_url'] ?? '')) void save({ proxy_url: value }, '已保存代理')
            },
          })),
      ),
    ),
    Card({ title: '重试' },
      h('div', { className: 'nai-grid', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' } },
        Field({ label: '重试间隔（秒）' }, h('input', { type: 'number', defaultValue: settings['retry_delay_seconds'] ?? 3, min: 0, max: 60, step: 1, onBlur: (e: Rec) => { const value = Number(e.target.value); if (value !== Number(settings['retry_delay_seconds'] ?? 3)) void save({ retry_delay_seconds: value }, '已保存重试间隔') } })),
        Field({ label: '最多尝试次数（含首次）' }, h('input', { type: 'number', defaultValue: settings['retry_max_attempts'] ?? 3, min: 1, max: 10, step: 1, onBlur: (e: Rec) => { const value = Number(e.target.value); if (value !== Number(settings['retry_max_attempts'] ?? 3)) void save({ retry_max_attempts: value }, '已保存尝试次数') } }))),
      h('p', { style: { margin: '8px 0 0', color: 'var(--nai-faint)', fontSize: 12 } }, '仅重试读取或确认未提交的请求；生成结果不明时不会重新提交。')),
    Card({ title: '备份与恢复（整库快照）' },
      h('p', { style: { margin: '0 0 8px', color: 'var(--nai-faint)', fontSize: 12 } },
        '备份含草稿、资料库、图片和历史记录。恢复时自动备份当前数据、保留本机代理并暂停队列，不影响 DSH 原生定时任务。'),
      h('label', { className: 'nai-row', style: { fontSize: 12, marginBottom: 10 } },
        h('input', { type: 'checkbox', checked: withCredentials, disabled: busy !== '', onChange: (e: Rec) => setWithCredentials(e.target.checked) }),
        '跨设备迁移时包含接口与明文令牌'),
      h('div', { className: 'nai-row', style: { marginBottom: 8 } },
        Button({ icon: 'download', onClick: () => void exportBackup(), disabled: busy !== '' }, busy === 'backup-export' ? '正在打包…' : '导出备份'),
        h('label', { className: 'nai-btn', style: { cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 } },
          h(Icon, { name: 'upload' }),
          busy === 'backup-preview' ? '正在读取…' : '选择备份文件预览',
          h('input', {
            type: 'file', accept: '.zip', className: 'nai-file-input', disabled: busy !== '',
            onChange: (e: Rec) => {
              const file = (e.target as HTMLInputElement).files?.[0]
              if (file) void pickRestore(file)
              ;(e.target as HTMLInputElement).value = ''
            },
          }),
        ),
      ),
      restorePreview ? h('div', { className: 'nai-kv', style: { marginTop: 6 } },
        h('span', { className: 'k' }, '备份时间'), h('span', null, String(restorePreview['created_at'] ?? '-')),
        h('span', { className: 'k' }, '草稿'), h('span', null, String((restorePreview['counts'] as Rec)?.['drafts'] ?? 0)),
        h('span', { className: 'k' }, '作品记录'), h('span', null, String((restorePreview['counts'] as Rec)?.['jobs'] ?? 0)),
        h('span', { className: 'k' }, '资料条目'), h('span', null, String((restorePreview['counts'] as Rec)?.['entries'] ?? 0)),
        h('span', { className: 'k' }, '图片文件'), h('span', null, String(restorePreview['files'] ?? 0)),
        h('span', { className: 'k' }, '凭据'), h('span', null, restorePreview['credentials_included'] ? '包含接口令牌（请妥善保管）' : '不含'),
        h('div', { className: 'nai-row', style: { marginTop: 8 } },
          Button({ kind: 'danger', icon: 'alert', onClick: () => void runRestore(), disabled: busy !== '' }, busy === 'backup-restore' ? '正在恢复…' : '恢复此备份（替换本机数据）'),
          Button({ ghost: true, onClick: () => { setRestorePreview(null); setRestoreFile(null) } }, '取消'),
        ),
      ) : null,
    ),
  )
}
