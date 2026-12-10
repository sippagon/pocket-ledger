// Serves the built SPA on App Service (Linux, Node 22) with no npm packages, so a cold start has nothing to
// download or install and uses almost no CPU (the free plan allows 60 CPU minutes a day). Files are read once,
// compressed once (Brotli, else gzip) and kept in memory: the free plan also caps outbound data at 165 MB a day.
// Unknown paths without a file extension get index.html, so client routes like /accounts load the app.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

const root = import.meta.dirname
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
}
const compressible = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest', '.txt'])
const security = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
}
const cache = new Map() // path → { body, br, gzip } | null (missing)

async function load(path) {
  if (!cache.has(path)) {
    try {
      const body = await readFile(path)
      const zip = compressible.has(extname(path)) && body.length > 1024
      cache.set(path, {
        body,
        br: zip ? brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }) : null,
        gzip: zip ? gzipSync(body, { level: 9 }) : null,
      })
    } catch {
      cache.set(path, null)
    }
  }
  return cache.get(path)
}

createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', ...security }).end()
    return
  }
  let pathname
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  } catch {
    res.writeHead(400, security).end()
    return
  }
  // Stay inside the build folder; this script itself is never served.
  let path = normalize(join(root, pathname))
  if (!path.startsWith(root + sep) && path !== root) path = join(root, 'index.html')
  if (path === join(root, 'server.mjs') || path === join(root, 'package.json')) path = join(root, '__missing__')
  if (pathname.endsWith('/')) path = join(path, 'index.html')

  let file = await load(path)
  if (!file && !extname(pathname)) {
    path = join(root, 'index.html') // client route
    file = await load(path)
  }
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...security }).end('Not found')
    return
  }

  const accept = req.headers['accept-encoding'] ?? ''
  const [body, encoding] = file.br && /\bbr\b/.test(accept) ? [file.br, 'br']
    : file.gzip && /\bgzip\b/.test(accept) ? [file.gzip, 'gzip'] : [file.body, undefined]
  res.writeHead(200, {
    'Content-Type': types[extname(path)] ?? 'application/octet-stream',
    'Content-Length': body.length,
    // Vite fingerprints everything under /assets; index.html must always be fresh to pick up a new deploy.
    'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...(encoding && { 'Content-Encoding': encoding }),
    Vary: 'Accept-Encoding',
    ...security,
  })
  res.end(req.method === 'HEAD' ? undefined : body)
}).listen(Number(process.env.PORT ?? 8080), () => console.log(`Pocket Ledger web on port ${process.env.PORT ?? 8080}`))
