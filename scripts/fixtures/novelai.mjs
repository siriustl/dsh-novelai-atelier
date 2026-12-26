import { createServer } from 'node:http'
import { zipSync } from 'fflate'

/** 给安装包和官方宿主测试复用同一份本地额度与图片响应。 */
export function novelaiFixture(png, workbench) {
  const response = Buffer.from(zipSync({ 'image_0.png': png }))
  const calls = []
  let creditReads = 0
  const server = createServer(async (req, res) => {
    if (workbench && req.url.startsWith('/api/nai/')) return workbench(req, res)
    if (req.url === '/v1/user/subscription' && req.method === 'GET') {
      creditReads++
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify({ active: true, tier: 3, expiresAt: Date.now() / 1000 + 3600, perks: {},
        trainingStepsLeft: { fixedTrainingStepsLeft: 0, purchasedTrainingSteps: 80 }, usage: { percent: 72, isNegative: false } }))
    }
    if (req.url === '/v1/ai/generate-image' && req.method === 'POST') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      calls.push(JSON.parse(Buffer.concat(chunks)))
      res.writeHead(200, { 'Content-Type': 'application/zip' })
      return res.end(response)
    }
    res.writeHead(404).end()
  })
  return { server, calls, get creditReads() { return creditReads } }
}
