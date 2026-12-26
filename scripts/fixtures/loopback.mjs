import { once } from 'node:events'

// Windows 可从 1024 起分配临时端口，其中几个端口会被 Fetch 拒绝为 “bad port”。
// 只对测试服务器刚获分配的端口重选，绝不重试实际请求。
const restricted = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566,
  6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080])

export async function listenLoopback(server) {
  for (;;) {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address()
    if (!restricted.has(port)) return `http://127.0.0.1:${port}`
    await new Promise(resolve => server.close(resolve))
  }
}
