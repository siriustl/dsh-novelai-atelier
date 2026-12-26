import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // 图像编解码和桌面运行时探针都有自己的线程，避免并发拉满所有核心。
    maxWorkers: '50%',
  },
})
