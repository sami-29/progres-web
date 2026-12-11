// A stand-in for the built Node entry, used by the deploy script tests. It answers the requests the
// deploy validation makes: two pages, and the logout route, which the real proxy answers itself
// (204 for the public origin, 403 for any other) and never forwards to MESRS.
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:http'

if (process.env.FAKE_ENV_OUT) {
  writeFileSync(
    process.env.FAKE_ENV_OUT,
    JSON.stringify({
      origin: process.env.PROGRES_WEB_ORIGIN ?? null,
      dev: process.env.PROGRES_DEV_ORIGINS ?? null,
      host: process.env.HOST ?? null,
      port: process.env.PORT ?? null,
    }),
  )
  process.exit(0)
}

const broken = process.env.FAKE_BROKEN === '1'
createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/fr/connexion') {
    res.statusCode = broken ? 500 : 200
    return res.end('ok')
  }
  if (req.method === 'GET' && req.url === '/fr/notes-detail?module=1') {
    res.statusCode = process.env.FAKE_BROKEN_DETAIL === '1' ? 404 : 200
    return res.end('ok')
  }
  if (req.method === 'POST' && req.url === '/api/session/logout') {
    res.statusCode = req.headers.origin === 'https://progres.samibentaleb.com' ? 204 : 403
    return res.end()
  }
  res.statusCode = 404
  res.end()
}).listen(Number(process.env.PORT), process.env.HOST ?? '127.0.0.1')
