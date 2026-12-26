/** 工作台与宿主共用对照批次的字段范围。每一组都从同一份基础请求派生。 */
export const VARIANT_FIELDS = [
  'model', 'scale', 'steps', 'cfg_rescale', 'strength', 'noise', 'seed', 'sampler',
  'quality_preset', 'negative_preset', 'prompt_suffix',
]

export function checkVariantFields(row: Record<string, unknown>): void {
  const unknown = Object.keys(row).filter((key) => !VARIANT_FIELDS.includes(key))
  if (unknown.length) throw new Error('对照批次只能改变提示词片段、模型及生成参数，无法修改 ' + unknown.join('、'))
}
