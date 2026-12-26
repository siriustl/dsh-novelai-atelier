import { describe, expect, it } from 'vitest'
import { compareRecipes, promptChange, recipeDraft } from '../client/recipe.ts'
import { readVariants } from '../client/variants.ts'

describe('参数对照', () => {
  it('保留小数、零值和整组追加词', () => {
    expect(readVariants('scale', '0\r\n\n 5.5 ', false)).toEqual([{ scale: 0 }, { scale: 5.5 }])
    expect(readVariants('prompt_suffix', 'blue sky, day\nsunset', false)).toEqual([
      { prompt_suffix: 'blue sky, day' }, { prompt_suffix: 'sunset' },
    ])
    expect(readVariants('json', '{}\n{"seed":0,"sampler":"Euler"}', false)).toEqual([{}, { seed: 0, sampler: 'Euler' }])
  })
  it('预览中指出无效行和 Medium 锁定项', () => {
    for (const line of ['[1]', '{', 'null', '{"steps":0}', '{"seed":-1}', '{"bad":true}']) {
      expect(() => readVariants('json', '{}\n\n' + line, false)).toThrow('第 3 行')
    }
    expect(() => readVariants('steps', '2.5', false)).toThrow('整数')
    expect(() => readVariants('scale', 'foo', false)).toThrow('引导强度')
    expect(() => readVariants('steps', '14\n20', true)).toThrow('Medium')
    expect(() => readVariants('seed', '1\n'.repeat(51), false)).toThrow('50')
  })
  it('逐槽比较，保留零值和关，忽略请求对象键的顺序、存储位置和账单', () => {
    const a = { operation: 'generate', request: {
      prompt: 'ocean', seed: 0, width: 832, characters: [{ prompt: 'pilot', x: 0 }, { prompt: 'cat' }],
      precise_references: [{ type: 'character', prefer_same_outfit: false }], output_subdir: 'one', max_anlas: 20,
    } }
    const b = { operation: 'img2img', request: {
      prompt: 'ocean', seed: 2, width: 832, characters: [{ x: 0, prompt: 'pilot' }],
      precise_references: [{ prefer_same_outfit: true, type: 'character' }], image_path: '/input.png',
    } }
    const diff = compareRecipes(a, b).filter((row) => row.changed)
    expect(diff.map((row) => row.label).sort()).toEqual(['操作', '种子', '角色槽 2 / 提示词', 'Precise 参考图 1 / 同款服装', '源图路径'].sort())
    expect(diff.map((row) => row.values)).toContainEqual(['关', '开'])
    expect(diff.map((row) => row.values)).toContainEqual(['0', '2'])
    expect(compareRecipes(a, a).some(row => row.changed)).toBe(false)
  })
  it('差异高亮保留重复词、原始空格、顺序和画面文字', () => {
    const phrase = 'sea, 1.2::red::, red, red\nText: Hi'
    const change = promptChange(phrase, 'sea, blue, red\nText: Hi')
    expect(change.join('')).toBe(phrase)
    expect(change[1]).toContain('1.2::red::')
    expect(change[2]).toContain('Text: Hi')
    expect(promptChange('a, b', 'b, a')[1]).toBe('a, b')
  })
  it('新草稿复制配方和资料引用，不继承任务状态或改写旧对象', () => {
    const job = { id: 'job', operation: 'generate', request: { prompt: 'ocean' }, library_refs: [{ id: 'actor' }], status: 'completed' }
    const draft = recipeDraft(job)
    expect(draft).not.toHaveProperty('status')
    draft.request.prompt = 'sky'
    draft.library_refs[0].id = 'new'
    expect(job.request.prompt).toBe('ocean')
    expect(job.library_refs[0]!.id).toBe('actor')
  })
})
