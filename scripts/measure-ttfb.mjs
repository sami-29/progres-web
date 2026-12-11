#!/usr/bin/env node
// Measures TCP, TLS and time-to-first-byte for the two hosts the ledger names, with no
// credential: one unauthenticated API path on progres.mesrs.dz and the public portal on
// progres.mesrs.dz. Cold = a fresh HTTP/2 connection per request; warm = sequential requests
// on one kept-alive HTTP/2 session, so only the first pays the handshake.
//
// HTTP/2 is used explicitly because that is what the host negotiates (ALPN h2); Node's
// `https` module only speaks HTTP/1.1, which would misreport the protocol in the ledger.
//
// The baseline was recorded from a home connection in Algeria. This script reports the vantage
// it actually ran from (hostname only); absolute times are not comparable across vantage points.
//
// Usage: node scripts/measure-ttfb.mjs [n]     (default n = 9)

import http2 from 'node:http2'
import os from 'node:os'
import { once } from 'node:events'

const n = Number(process.argv[2] ?? 9)
const TIMEOUT_MS = 20_000
const TARGETS = [
  { name: 'api (no token)', origin: 'https://progres.mesrs.dz', path: '/api/infos/AnneeAcademiqueEncours' },
  { name: 'public portal', origin: 'https://progres.mesrs.dz', path: '/webetu/' },
]

const ms = (from) => Number(process.hrtime.bigint() - from) / 1e6
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
const round = (value) => (value === null ? null : Math.round(value))

const connect = async (origin) => {
  const started = process.hrtime.bigint()
  const session = http2.connect(origin)
  const timing = { connect: null, tls: null }
  session.socket.once('connect', () => {
    timing.connect = ms(started)
  })
  session.socket.once('secureConnect', () => {
    timing.tls = ms(started)
  })
  const [error] = await Promise.race([
    once(session, 'connect').then(() => [null]),
    once(session, 'error').then(([failure]) => [failure]),
    new Promise((resolve) => setTimeout(() => resolve([new Error('timeout')]), TIMEOUT_MS)),
  ])
  if (error !== undefined && error !== null) {
    session.destroy()
    throw error
  }
  timing.handshake = ms(started)
  return { session, timing }
}

const stream = async (session, target) => {
  const started = process.hrtime.bigint()
  const req = session.request({
    ':method': 'GET',
    ':path': target.path,
    'user-agent': 'progres-bench/1.0 (benchmark ledger, no credential)',
  })
  req.end()
  try {
    const [headers] = await Promise.race([
      once(req, 'response'),
      once(req, 'error').then(([error]) => {
        throw error
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)),
    ])
    const ttfb = ms(started)
    req.resume()
    req.on('error', () => undefined)
    return { ttfb, status: headers[':status'] ?? null }
  } catch (error) {
    req.close()
    return { error: error.code ?? error.message }
  }
}

const summarise = (label, timings, extra = '') => {
  const ok = timings.filter((timing) => timing.error === undefined)
  const failed = timings.filter((timing) => timing.error !== undefined)
  const values = ok.map((timing) => timing.ttfb)
  console.log(
    `\n${label}: ${ok.length}/${timings.length} answered${
      failed.length ? `, ${failed.length} failed (${[...new Set(failed.map((f) => f.error))].join(', ')})` : ''
    }${extra}`,
  )
  if (ok.length === 0) return
  console.log(
    `  TTFB ms: median ${round(median(values))}, min ${round(Math.min(...values))}, max ${round(Math.max(...values))}  (n=${ok.length})`,
  )
  console.log(`  TTFB each: ${values.map(round).join(', ')}`)
  console.log(`  status: ${[...new Set(ok.map((t) => t.status))].join(', ')}`)
}

console.log(`vantage: ${os.hostname()} (${os.platform()} ${os.release()}), n=${n} per mode`)

for (const target of TARGETS) {
  console.log(`\n=== ${target.name}: ${target.origin}${target.path}`)
  const cold = []
  const handshakes = []
  for (let i = 0; i < n; i += 1) {
    try {
      const { session, timing } = await connect(target.origin)
      handshakes.push(timing)
      const answer = await stream(session, target)
      // The baseline's cold TTFB starts at the connection attempt, so the handshake is in it.
      cold.push(
        answer.error === undefined
          ? { ...answer, ttfb: answer.ttfb + timing.handshake }
          : answer,
      )
      session.close()
    } catch (error) {
      cold.push({ error: error.code ?? error.message })
    }
  }
  const protocol = []
  if (handshakes.length > 0) protocol.push('ALPN h2')
  summarise('cold (fresh connection per request)', cold, `; ${protocol.join(', ')}`)
  console.log(
    `  TCP connect ms: ${handshakes.map((t) => round(t.connect)).join(', ')}`,
  )
  console.log(
    `  TLS handshake ms (from connect start): ${handshakes.map((t) => round(t.tls)).join(', ')}`,
  )

  const { session } = await connect(target.origin)
  const warm = []
  for (let i = 0; i < n + 1; i += 1) {
    const timing = await stream(session, target)
    // The first stream opens nothing new; the n after it are the reused-connection reads.
    if (i > 0) warm.push(timing)
  }
  summarise('warm (one reused HTTP/2 connection)', warm)
  session.close()
}
