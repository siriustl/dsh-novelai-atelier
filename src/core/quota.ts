/** V5 Full High、832×1216、23 步的满池参考值。 */
export const OFFICIAL_V5_IMAGES_PER_BAR = 1730

/** 额度原值参与计算，仅在展示时保留到百分数小数点后两位。 */
export function percentLabel(value: number): string {
  if (value > 0 && value < 0.01) return '<0.01%'
  return Math.round(value * 100) / 100 + '%'
}
