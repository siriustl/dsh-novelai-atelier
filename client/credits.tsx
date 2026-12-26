import { OFFICIAL_V5_IMAGES_PER_BAR, percentLabel } from '../src/core/quota.ts'
import { dateTimeLabel } from './format.ts'
import type { Rec } from './api.ts'
import { h } from './ui.tsx'

export function balanceLabel(credits?: Rec | null): string | null {
  const points = credits?.remaining_points
  const value = points ?? credits?.anlas?.total
  if (value == null) return null
  return Number(value).toLocaleString('zh-CN') + (points == null ? ' Anlas' : ' 点')
}

/** 接口列表单独查询和顶部全部查询共用同一套显示规则。 */
export function creditFields(endpoint: Rec, credits: Rec, allowance?: Rec | null): [string, string][] {
  const note = String(endpoint.subscription_note ?? '').trim()
  const tier = Number(credits.tier ?? 0)
  const plan = tier >= 3 ? 'Opus' : tier ? 'Tier ' + tier : ''
  const subscription = credits.active === true
    ? [plan, '生效中'].filter(Boolean).join(' · ')
    : credits.active === false ? '无有效订阅' : plan
  const expires = Number(credits.expires_at) > 0 ? dateTimeLabel(credits.expires_at) : ''
  const fields: [string, string][] = [
    ['余额', balanceLabel(credits) ?? '未返回'],
    ['订阅', [subscription, endpoint.official ? '' : note].filter(Boolean).join(' · ') || '未返回'],
    ['到期', expires || (!endpoint.official && endpoint.subscription_expires) || '—'],
  ]
  const usage = credits.v5_usage_summary
  const share = Number(endpoint.v5_share ?? 1)
  if (usage?.remaining_percent != null) {
    const purchased = usage.purchased_percent > 0 ? '（购买额度 ' + percentLabel(usage.purchased_percent) + '）' : ''
    fields.push(['V5 余量', percentLabel(usage.remaining_percent) + purchased])
  } else if (share > 1) {
    fields.push(['V5 份额', `1/${share}（满池约 ${Math.round(OFFICIAL_V5_IMAGES_PER_BAR / share)} 张 832×1216）`])
  }
  if (allowance?.ok) {
    const percent = allowance.percent == null ? '—' : percentLabel(allowance.percent)
    const count = `${allowance.available_images ?? '—'} / ${allowance.capacity_images ?? '—'} 张`
    fields.push(['站点 V5 余量', percent + '（' + count + (allowance.share_count ? `，${allowance.share_count} 人拼车` : '') + '）'])
  } else if (allowance || (endpoint.quota_kind ?? 'none') !== 'none') {
    fields.push(['站点额度', allowance?.note || '未配置站点登录令牌'])
  }
  return fields
}

export function CreditDetails({ endpoint, credits, allowance }: { endpoint: Rec; credits: Rec; allowance?: Rec | null }): Rec {
  return h('div', { className: 'nai-kv', style: { marginTop: 6 } },
    creditFields(endpoint, credits, allowance).map(([label, value]) => [
      h('span', { key: label, className: 'k' }, label),
      h('span', { key: label + '-value' }, value),
    ]))
}
