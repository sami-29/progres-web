import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { parse } from 'yaml'

const contractPath = new URL('../openapi/mesrs.openapi.yaml', import.meta.url)
const EXPECTED_ORIGIN = 'https://progres.mesrs.dz'
const EVIDENCE_LEVELS = new Set(['verified', 'inferred', 'unverified'])
const RATE_LIMIT_BUCKETS = new Set(['login'])
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace']
const FORBIDDEN = ['quittance.mesrs.dz', '/qitus', 'getLegacyDischarge']

const raw = await readFile(contractPath, 'utf8')
const contract = parse(raw)
const errors = []

const fail = (message) => errors.push(message)

if (!/^3\.1\./.test(String(contract.openapi))) {
  fail(`openapi must be 3.1.x, got ${contract.openapi}`)
}

const origins = (contract.servers ?? []).map((server) => server.url)
if (origins.length !== 1 || origins[0] !== EXPECTED_ORIGIN) {
  fail(`the contract must name exactly one server, ${EXPECTED_ORIGIN} (ADR 0007); got ${JSON.stringify(origins)}`)
}

for (const forbidden of FORBIDDEN) {
  if (origins.some((origin) => origin.includes(forbidden))) {
    fail(`a server must not name ${forbidden} (ADR 0007)`)
  }
  for (const path of Object.keys(contract.paths ?? {})) {
    if (path.includes(forbidden)) fail(`path ${path} must not reference ${forbidden} (ADR 0007)`)
  }
  for (const tag of (contract.tags ?? []).map((entry) => entry.name)) {
    if (tag.includes(forbidden)) fail(`tag ${tag} must not reference ${forbidden} (ADR 0007)`)
  }
}

const declaredTags = new Set((contract.tags ?? []).map((tag) => tag.name))
const usedTags = new Set()
const counts = { verified: 0, inferred: 0, unverified: 0 }
let operationCount = 0

for (const [path, item] of Object.entries(contract.paths ?? {})) {
  for (const method of HTTP_METHODS) {
    const operation = item[method]
    if (!operation) continue
    operationCount += 1
    const label = `${method.toUpperCase()} ${path}`

    if (!operation.operationId) fail(`${label} has no operationId`)
    else if (FORBIDDEN.some((forbidden) => operation.operationId.includes(forbidden))) {
      fail(`${label} operationId ${operation.operationId} must not reference the dropped legacy route`)
    }

    const evidence = operation['x-evidence']
    if (!EVIDENCE_LEVELS.has(evidence)) {
      fail(`${label} must carry x-evidence: verified, inferred or unverified; got ${JSON.stringify(evidence)}`)
    } else {
      counts[evidence] += 1
    }

    for (const tag of operation.tags ?? []) {
      usedTags.add(tag)
      if (!declaredTags.has(tag)) fail(`${label} uses undeclared tag ${tag}`)
    }

    const rateLimit = operation['x-rate-limit']
    if (rateLimit !== undefined && !RATE_LIMIT_BUCKETS.has(rateLimit)) {
      fail(`${label} has unknown x-rate-limit bucket ${JSON.stringify(rateLimit)}`)
    }
  }
}

for (const tag of declaredTags) {
  if (!usedTags.has(tag)) fail(`tag ${tag} is declared but no operation uses it`)
}

if (errors.length > 0) {
  for (const error of errors) console.error(`contract lint: ${error}`)
  process.exit(1)
}

console.log(
  `contract lint: ${operationCount} operations, ${counts.verified} verified, ${counts.inferred} inferred, ${counts.unverified} unverified`,
)
