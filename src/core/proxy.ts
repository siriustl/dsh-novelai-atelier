/** 仅用于代理配置。生图地址和扩展额度接口仍只接受 HTTP(S)。 */
export function checkProxyUrl(value: string): string {
  const text = value.trim().replace(/\/+$/u, '')
  if (!text) return ''
  const url = URL.canParse(text) ? new URL(text) : null
  if (!url || !['http:', 'https:', 'socks5:', 'socks:'].includes(url.protocol)
    || !url.hostname || url.username || url.password || url.search || url.hash
    || (url.pathname && url.pathname !== '/') || (url.protocol.startsWith('socks') && !url.port)) {
    throw new Error('请填写不带凭据的 HTTP、HTTPS 或 SOCKS5 代理地址，SOCKS5 需要指定端口')
  }
  return text
}
